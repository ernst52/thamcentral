# ThamCentral

ระบบเว็บภายในของ Chiang Mai Caving Club ช่วยให้สมาชิกค้นหาถ้ำ ดูข้อมูลบนแผนที่ และวางแผนทริปได้ในที่เดียว

## 1. ภาพรวมโครงงาน

- รหัสทีม ENGSE601: T15
- ระบบทำอะไร (2–3 ประโยค):
  ThamCentral เป็นเว็บแอปภายในของ Chiang Mai Caving Club ให้สมาชิกค้นหาและกรองถ้ำตามความยาว ความลึก และจังหวัด ดูตำแหน่งบนแผนที่พร้อมคำเตือนพื้นที่อ่อนไหว โดยแปลงข้อมูลจากไฟล์ KML เป็นฐานข้อมูล PostgreSQL ที่ค้นหาได้ นอกจากนี้สมาชิกที่เป็นผู้ให้ข้อมูลเสนอแก้ไขข้อมูลผ่านการอนุมัติได้ และสมาชิกทุกคนสร้าง PDF สรุปทริปได้
- ผู้ใช้หลัก: สมาชิกชมรม (มือใหม่และมีประสบการณ์) ผู้ให้ข้อมูล และผู้ดูแลระบบ
- หน่วยงานหรือผู้ใช้จริงที่ร่วมโครงงาน (ไม่ใส่ชื่อบุคคล): Chiang Mai Caving Club กลุ่มสมาชิกสำรวจถ้ำภาคเหนือ
- สถานะตอนนี้ (Sprint และส่วนที่ทำเสร็จแล้ว):
    - สิ่งที่กำลังทำ: แผนการทดสอบ (CP2), ปรับหน้าตาเว็บ, load test และเตรียม deploy
    - ส่วนที่ทำเสร็จแล้ว:
        - โครงสร้าง backend แบบ N-tier (`routes` → `controllers` → `services` → `models`) เชื่อมต่อ PostgreSQL
        - นำเข้าข้อมูลถ้ำ 6,293 รายการจากไฟล์ KML
        - ล็อกอินด้วย JWT, รหัสเชิญ, รีเซ็ตรหัสผ่าน, สิทธิ์ 3 ระดับ และการยอมรับข้อกำหนด
        - ค้นหา กรอง และแผนที่ Leaflet พร้อมคำเตือน land_status
        - หน้ารายละเอียดถ้ำ พร้อมรูป แผนผังถ้ำ และถ้ำใกล้เคียง
        - คำขอเพิ่ม แก้ไข ลบถ้ำ การอนุมัติ และประวัติการแก้ไข
        - API ผู้ดูแลระบบ: จัดการถ้ำ บัญชี คำขอ และสถิติ
        - API โปรไฟล์ รูปประจำตัว บันทึกการเข้าถ้ำ และรายการโปรด
        - PDF สรุปทริป (ไม่บันทึกข้อมูลทริปในระบบ)
        - จำกัดจำนวนครั้งล็อกอิน ตรวจชนิดไฟล์ และกันเครื่องมือค้นหา
- การทดสอบที่มีอยู่แล้ว: integration test ฝั่ง API 15 ไฟล์ (node:test + Supertest) ใน `backend/tests/`
- ระบบที่ deploy แล้ว (URL ถ้ายังไม่มี เขียนว่ายังไม่มี): ยังไม่มี

## 2. ทีมและหน้าที่

| สมาชิก | GitHub | บทบาทในโครงงาน | ฟีเจอร์หรือโมดูลที่รับผิดชอบ | งาน V&V ที่รับผิดชอบ |
|---|---|---|---|---|
| ปลา | @ernst52 | หัวหน้าทีม, Backend | ฐานข้อมูล, นำเข้า KML, REST API, Access Gate, จัดการบัญชี, Admin Panel | unit/integration test ฝั่ง API, ทดสอบความปลอดภัย (ยิง route ไม่มี token, SQL injection), review โค้ดส่วนระดับ 3 |
| จ้อง | @siri-se | Frontend | หน้าแรก, แผนที่, หน้ารายละเอียดถ้ำ, หน้า login/ข้อกำหนด, แบนเนอร์เตือน, UI ทริปและ PDF | ทดสอบ system ฝั่ง UI (responsive ≥ 360px, คำเตือนแสดงครบ), ตรวจ PDF, เก็บแบบสอบถาม UAT |

- อาจารย์ที่ปรึกษาโครงงาน: ธนิต เกตุแก้ว

## 3. เทคโนโลยีและการรันระบบ

- ภาษา เฟรมเวิร์ก และฐานข้อมูล: JavaScript, Node.js/Express (backend), HTML/CSS/JavaScript + Leaflet (frontend), PostgreSQL
- บริการภายนอกที่ระบบใช้: บริการแผนที่ภาพพื้นหลัง (map tile) สำหรับ Leaflet ไม่มีบริการอีเมลหรือล็อกอินภายนอก
- สิ่งที่ต้องติดตั้งก่อน: Node.js 22, PostgreSQL

ติดตั้งและรันบนเครื่องตัวเอง

```bash
cd backend
cp .env.example .env     # แก้ค่า DB และ JWT secret ในไฟล์ .env
npm install
# สร้างฐานข้อมูล แล้วรัน scripts/schema.sql เพื่อสร้างตาราง
npm start
```

รันชุดทดสอบ (ต้องมีฐานข้อมูลและบัญชีทดสอบ `TEST_<ROLE>_USER` / `TEST_<ROLE>_PASS` ใน `.env` สำหรับ ADMIN, MEMBER และ CONTRIBUTOR)

```bash
cd backend
npm test
```

## 4. เอกสารของโครงงาน

| เอกสาร | ไฟล์ใน repo | ฉบับหรือสถานะ |
|---|---|---|
| แบบเสนอโครงงาน | [docs/srs/proposal.pdf](docs/srs/proposal.pdf) | [ร่าง / 1.0] |
| SRS และ RTM | [docs/srs/STS-T15.pdf](docs/srs/STS-T15.pdf) | [ร่าง / 1.0 (tag srs-v1.0)] |
| เอกสารออกแบบ | [docs/design/](docs/design/) | [ยังไม่ได้ทำ] |
| V&V Profile | [docs/vv/00-vv-profile.md](docs/vv/00-vv-profile.md) | [ร่าง] |
| V&V Strategy | [docs/vv/02-vv-strategy.md](docs/vv/02-vv-strategy.md) | [ร่าง] |
| แผนการทดสอบ (CP2) | [docs/vv/cp2/](docs/vv/cp2/) | ร่าง 0.1 |
| จุดตรวจ CP1–CP5 | [docs/vv/](docs/vv/) | CP1 เสร็จแล้ว · CP2 ร่าง · CP3–CP5 ยังไม่ถึงกำหนด |

## 5. การทำงานร่วมกันและการแจ้งข้อบกพร่อง

- branch หลัก: `main` ห้าม push เข้า `main` โดยตรง
- วิธีรวมโค้ด: ทำใน branch แยก (เช่น `feat/...`, `fix/...`, `chore/...`) แล้วเปิด pull request เข้า `main`
- กติกาการรีวิว: pull request ต้องได้ Approve จากสมาชิกอีกคน และ CI ต้องผ่านก่อน merge ส่วนที่เป็นระดับ 3 (Access Gate, land_status/คำเตือน, approval flow) ต้องผ่าน checklist ระดับ 3 ด้วย
- ผู้รีวิว: สมาชิกอีกคนในทีมรีวิว pull request ของกันและกัน (ปลา ↔ จ้อง) ผู้เปิด pull request ห้ามกด merge งานตัวเองก่อนได้ Approve
- CI ที่รันทุก pull request: GitHub Actions ([.github/workflows/lint.yml](.github/workflows/lint.yml)) รัน ESLint ใน `backend/` ด้วย `npm run lint` (ต้องไม่มี error และ warning)
- ตรวจก่อนเปิด pull request: `cd backend` แล้ว `npm run lint` และ `npm test`
- แจ้งข้อบกพร่อง: เปิด issue ติดป้าย `type:defect` กับป้ายความรุนแรงหนึ่งป้าย `severity:critical`, `severity:major` หรือ `severity:minor`
- รุ่นของเอกสาร: ใช้ git tag เช่น `srs-v1.0`, `srs-v1.1`