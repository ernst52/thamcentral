import path from 'path';
import { fileURLToPath } from 'url';
import PDFDocument from 'pdfkit';
import { fetchCaveByCode } from './caveService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = path.join(__dirname, '../../assets/fonts'); // Sarabun: pdfkit's built-in fonts have no Thai

// Works out what the PDF says about the cave (FR-07.12). Both kinds return the same fields, so the drawing code doesn't care which it got
export async function fetchTripCave(trip) {
    if (!trip.cave_code) { // typed by hand, the system knows nothing about this cave
        return {
            in_system: false,
            name: trip.cave_name,
            code: null,
            location: trip.cave_location,
            land_status: null, // unknown to us, so no land warning, the "not in system" note is shown instead
            land_status_note: null
        };
    }

    const cave = await fetchCaveByCode(trip.cave_code); // 404 if wrong code or soft deleted

    const hasCoords = cave.cave_latitude !== null && cave.cave_longitude !== null;
    const coords = hasCoords
        ? `${Number(cave.cave_latitude).toFixed(6)}, ${Number(cave.cave_longitude).toFixed(6)}` // pg returns DECIMAL as a string. 6 decimals = about 10 cm
        : null;

    return {
        in_system: true,
        name: cave.cave_name ?? cave.cave_code, // cave_name can be empty in the DB
        code: cave.cave_code,
        location: [coords, cave.cave_locality, cave.cave_province].filter(Boolean).join(' - ') || null, // skip whatever is missing
        land_status: cave.cave_land_status, // anything but OPEN = warning on every page (FR-07.05)
        land_status_note: cave.cave_land_status_note
    };
}

// PDF DRAWING
const LABEL_WIDTH = 170; // left column, the values start after it

// Thai has no spaces between words, so pdfkit can't tell where a line may break. Put an invisible break point (zero-width space) between words
const thaiWords = new Intl.Segmenter('th', { granularity: 'word' });

function wrapThai(text) {
    return text.replace(/[\u0E00-\u0E7F]+/g, run => [...thaiWords.segment(run)].map(s => s.segment).join('\u200B'));
}

// 2030-01-11T01:00 -> Fri, 11 Jan 2030, 01:00. UTC on both sides, so the time is printed exactly as typed
function formatTime(value) {
    return new Date(`${value}Z`).toLocaleString('en-GB', {
        timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
}

// One row: English label with Thai under it on the left, the value on the right
function drawRow(doc, english, thai, value) {
    const { left, right, bottom } = doc.page.margins;
    const valueX = left + LABEL_WIDTH;
    const valueWidth = doc.page.width - right - valueX;
    const text = wrapThai(value);

    const height = Math.max(doc.font('regular').fontSize(12).heightOfString(text, { width: valueWidth }), 32); // 32 = the two label lines
    if (doc.y + height > doc.page.height - bottom) doc.addPage(); // keep a row together when it fits on one page

    const page = doc.page;
    const y = doc.y;
    doc.font('bold').fontSize(11).text(english, left, y, { width: LABEL_WIDTH - 10 });
    doc.font('regular').fontSize(10).text(thai, left, y + 15, { width: LABEL_WIDTH - 10 });
    doc.font('regular').fontSize(12).text(text, valueX, y, { width: valueWidth });

    // A very long value continues on the next page by itself, then only doc.y is right
    const rowEnd = doc.page === page ? Math.max(doc.y, y + height) : doc.y;
    doc.x = left;
    doc.y = rowEnd + 8;
}


// Printed at the bottom of every page (FR-07.03, .04)
const FOOTER_LINES = [
    'ThamCentral is not a rescue service and does not replace emergency numbers. In an emergency call 1669 or 1155.',
    'ThamCentral ไม่ใช่บริการกู้ภัยและไม่ทดแทนช่องทางฉุกเฉิน หากเกิดเหตุฉุกเฉินโทร 1669 หรือ 1155',
    'Confidential: for club members and the trusted contacts they give it to. Do not publish or share publicly.',
    'เอกสารลับ: สำหรับสมาชิกชมรมและผู้ที่สมาชิกไว้วางใจเท่านั้น ห้ามเผยแพร่ต่อสาธารณะ',
    'Cave data may be incomplete or inaccurate. Check the real conditions before the trip.',
    'ข้อมูลถ้ำอาจไม่ครบถ้วนหรือไม่ถูกต้อง โปรดตรวจสอบสภาพจริงก่อนเดินทาง'
];

function drawFooters(doc) {
    const { start, count } = doc.bufferedPageRange();

    for (let i = start; i < start + count; i++) {
        doc.switchToPage(i);
        const { left, right, bottom } = doc.page.margins;
        const width = doc.page.width - left - right;
        const top = doc.page.height - bottom + 10;

        doc.page.margins.bottom = 0; // writing inside the margin would make pdfkit add a new page
        doc.moveTo(left, top).lineTo(left + width, top).lineWidth(0.5).stroke();

        doc.font('bold').fontSize(8).text(FOOTER_LINES.slice(0, 2).map(wrapThai).join('\n'), left, top + 6, { width }); // emergency lines stand out
        doc.font('regular').fontSize(8).text(FOOTER_LINES.slice(2).map(wrapThai).join('\n'), { width });
        doc.text(`Page ${i - start + 1} / ${count}`, { width, align: 'right' });

        doc.page.margins.bottom = bottom; // put it back
    }
}


const LAND_STATUS_TEXT = { // OPEN is missing on purpose: no warning for it
    RESTRICTED: { en: 'Restricted access', th: 'จำกัดการเข้าถึง' },
    PERMIT_REQUIRED: { en: 'Permit required', th: 'ต้องขออนุญาต' },
    CLOSED: { en: 'Closed', th: 'ปิด' },
    UNKNOWN: { en: 'Land status unknown', th: 'ไม่ทราบสถานะพื้นที่' }
};

// Only for caves in the system: a cave typed by hand has no land status, it gets the "not in the system" note instead
function needsLandWarning(cave) {
    return cave.in_system && cave.land_status !== 'OPEN';
}

// Red lines at the top of every page when the cave isn't OPEN (FR-07.05)
function drawLandWarnings(doc, cave) {
    if (!needsLandWarning(cave)) return;

    const status = LAND_STATUS_TEXT[cave.land_status];
    const text = `WARNING: ${status.en}. Check access and permission before visiting this cave.\n` +
        `คำเตือน: ${status.th} โปรดตรวจสอบสิทธิ์การเข้าพื้นที่ก่อนเดินทาง`;
    const { start, count } = doc.bufferedPageRange();

    for (let i = start; i < start + count; i++) {
        doc.switchToPage(i);
        const { left, right } = doc.page.margins;
        doc.font('bold').fontSize(9).fillColor('#b00020')
            .text(wrapThai(text), left, 20, { width: doc.page.width - left - right }); // y 20 = inside the empty top margin
        doc.fillColor('black'); // the footers are drawn after this
    }
}

// trip = validated form, cave = result of fetchTripCave. Returns the open document: the caller pipes it out and calls end()
export function buildTripPdf(trip, cave) {
    const doc = new PDFDocument({
        size: 'A4',
        margins: { top: 60, bottom: 140, left: 50, right: 50 }, // big bottom margin leaves room for drawFooters
        bufferPages: true, // keep finished pages open, so text can be added to every page at the end
        info: { Title: 'Trip summary' }
    });
    doc.registerFont('regular', path.join(FONT_DIR, 'Sarabun-Regular.ttf'));
    doc.registerFont('bold', path.join(FONT_DIR, 'Sarabun-Bold.ttf'));

    doc.font('bold').fontSize(20).text('Trip summary / เอกสารสรุปทริป');
    doc.moveDown(0.5);

    // Most urgent first: whoever holds this paper needs the call-out time and a phone number
    drawRow(doc, 'Call-out time', 'เวลา Call-out', formatTime(trip.callout_at));
    drawRow(doc, 'If you hear nothing by then', 'หากยังไม่ได้รับการติดต่อ',
        'Call the trip leader, then the emergency contact. If nobody can confirm the group is safe, call 1669 or 1155 and read them this page.\n' +
        'โทรหาหัวหน้าทริป แล้วโทรหาผู้ติดต่อฉุกเฉิน หากไม่มีใครยืนยันได้ว่ากลุ่มปลอดภัย ให้โทร 1669 หรือ 1155 และแจ้งข้อมูลในเอกสารนี้');   
    drawRow(doc, 'Emergency contact', 'ผู้ติดต่อฉุกเฉิน', `${trip.emergency_contact.name}\n${trip.emergency_contact.phone}`);
    drawRow(doc, 'Trip leader', 'หัวหน้าทริป', `${trip.leader.name}\n${trip.leader.phone}`);
    drawRow(doc, `Members (${trip.members.length})`, 'รายชื่อสมาชิก', trip.members.map((name, i) => `${i + 1}. ${name}`).join('\n') || '-');
    drawRow(doc, 'Cave', 'ถ้ำ', cave.code ? `${cave.name} (${cave.code})` : cave.name);
    if (!cave.in_system) drawRow(doc, 'Note', 'หมายเหตุ', 'This cave is not in the system\nถ้ำนี้ไม่มีข้อมูลในระบบ'); // FR-07.12
    drawRow(doc, 'Location', 'ตำแหน่ง', cave.location ?? '-');
    if (needsLandWarning(cave)) { // the short warning is on every page, the admin's full note is printed once here (BRL-04)
        const status = LAND_STATUS_TEXT[cave.land_status];
        drawRow(doc, 'Land status', 'สถานะพื้นที่', [`${status.en} / ${status.th}`, cave.land_status_note].filter(Boolean).join('\n'));
    }    
    drawRow(doc, 'Entry time', 'เวลาเข้าถ้ำ', formatTime(trip.entry_at));
    drawRow(doc, 'Estimated exit time', 'เวลาออกโดยประมาณ', formatTime(trip.exit_at));
    drawRow(doc, 'Meeting point / route', 'จุดนัดพบหรือเส้นทาง', trip.meeting_point);
    
    // Last, when the number of pages is known
    drawLandWarnings(doc, cave);
    drawFooters(doc);

    return doc;
}