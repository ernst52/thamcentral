import { fetchTripCave, buildTripPdf } from '../services/tripService.js';

// POST /api/trips/pdf: makes the trip summary and sends it straight back (FR-07.01)
// Nothing is saved: no DB row, no file on disk, and no trip details in the logs (FR-07.13)
export async function conCreateTripPdf(req, res, next) {
    try {
        const trip = req.body; // already checked by createTripPdfSchema
        const cave = await fetchTripCave(trip); // 404 if the cave code is wrong
        const doc = buildTripPdf(trip, cave);

        // Set only after everything above worked, so an error still goes out as normal JSON
        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="trip-summary-${trip.entry_at.slice(0, 10)}.pdf"`, // date only, no cave name
            'Cache-Control': 'private, no-store' // the browser must not keep a copy either
        });

        doc.pipe(res); // stream to the client
        doc.end(); // finish the PDF, this also ends the response
    } catch(err) {
        next(err)
    }
}