const functions = require('firebase-functions');
const { onRequest, onCall } = require('firebase-functions/v2/https');
const { onValueUpdated } = require("firebase-functions/v2/database");
const admin = require('firebase-admin');

admin.initializeApp();

const DEFAULT_ROOT = "calendars";
const READONLY_ROOT = "calendars_readonly";

// Calendar Data Service
const CalendarService = {
    parseCalendarPath(path) {
        const parts = path.split('/');
        return {
            isReadOnly: parts[0] === "view",
            id: parts[0] === "view" ? parts[2] : parts[1]
        };
    },

    async getCalendarData(id, isReadOnly = false) {
        const rootNode = isReadOnly ? READONLY_ROOT : DEFAULT_ROOT;
        const calendarRef = admin.database().ref(rootNode).child(id);
        const snapshot = await calendarRef.once('value');
        const calendarData = snapshot.val();

        if (!calendarData) {
            throw new functions.https.HttpsError('not-found', 'Calendar not found');
        }

        return { data: calendarData, ref: calendarRef };
    }
};

// ICS Generation Service
const ICSService = {
    escapeText(text) {
        return text.replace(/\\/g, '\\\\')
            .replace(/;/g, '\\;')
            .replace(/,/g, '\\,')
            .replace(/\n/g, '\\n');
    },

    formatDateTime(dateTime) {
        return dateTime.replace(/[-:]/g, '').replace('.000Z', 'Z');
    },

    createEventBlock(event) {
        const eventLines = [
            "BEGIN:VEVENT",
            `UID:${event.id}`,
            `DTSTART:${this.formatDateTime(event.start)}`,
            `DTEND:${this.formatDateTime(event.end)}`,
            `SUMMARY:${this.escapeText(event.title)}`,
            `DESCRIPTION:${this.escapeText(event.description)}`
        ];

        if (event.recurrencerule) {
            eventLines.push(`RRULE:${event.recurrencerule}`);
        }

        eventLines.push("END:VEVENT");
        return eventLines.join("\n");
    },

    generateICS(calendarData, id) {
        const events = (calendarData?.events ?? []).map(event => this.createEventBlock(event));

        return [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            `PRODID:-//PasteCal//${id}//EN`,
            ...events,
            "END:VCALENDAR"
        ].join("\n");
    }
};

// ID Generation Service
const IDService = {
    generateNanoId(length = 21) {
        const generateChar = (n) => {
            if (n < 36) return n.toString(36);
            if (n < 62) return (n - 26).toString(36).toUpperCase();
            return this.generateNanoId(1);
        };

        const randomValues = crypto.getRandomValues(new Uint8Array(length));
        return Array.from(randomValues)
            .map(val => generateChar(val & 63))
            .join('');
    },

    async generateUniquePublicId(attempts = 5) {
        for (let i = 0; i < attempts; i++) {
            const publicViewId = this.generateNanoId(5);
            try {
                await CalendarService.getCalendarData(publicViewId, true);
            } catch (error) {
                if (error.code === 'not-found') return publicViewId;
                throw error;
            }
        }
        throw new functions.https.HttpsError('internal', 'Failed to generate a unique public view ID');
    }
};

// Cloud Functions
exports.generateICSV2 = onRequest({ cors: true }, async (req, res) => {
    try {
        // Extract ID directly from path, removing potential .ics suffix and leading slash
        const pathId = req.path.replace(/^\//, '').replace(/[.]ICS$/i, '');

        if (!pathId) {
            console.error('Error generating ICS: No ID found in path', req.path);
            res.status(400).send('Bad Request: Calendar ID missing');
            return;
        }

        console.log('Attempting to generate ICS for calendar ID:', pathId);

        let calendarData = null;
        let isReadOnlySource = false;

        // 1. Try fetching from read-only root first
        try {
            const { data } = await CalendarService.getCalendarData(pathId, true); // isReadOnly = true
            calendarData = data;
            isReadOnlySource = true;
            console.log(`Found calendar ${pathId} in read-only root.`);
        } catch (error) {
            if (error.code === 'not-found') {
                // Expected if it's not a read-only ID, try default root next
                console.log(`Calendar ${pathId} not found in read-only root. Trying default root.`);
            } else {
                // Unexpected error fetching from read-only
                throw error; // Re-throw other errors
            }
        }

        // 2. If not found in read-only, try fetching from default root
        if (!calendarData) {
            try {
                const { data } = await CalendarService.getCalendarData(pathId, false); // isReadOnly = false
                calendarData = data;
                isReadOnlySource = false; // Explicitly set
                console.log(`Found calendar ${pathId} in default root.`);
            } catch (error) {
                if (error.code === 'not-found') {
                    // Not found in either location
                    console.error(`Calendar ${pathId} not found in default or read-only roots.`);
                    res.status(404).send('Calendar not found');
                    return;
                } else {
                    // Unexpected error fetching from default
                    throw error; // Re-throw other errors
                }
            }
        }

        // 3. Generate ICS if data was found
        if (calendarData) {
            const icsData = ICSService.generateICS(calendarData, pathId);
            console.log(`Successfully generated ICS for ${pathId} (from ${isReadOnlySource ? 'read-only' : 'default'} source).`);
            res.set('Content-Type', 'text/calendar').send(icsData);
        } else {
            // This case should technically be handled by the catches above, but as a safeguard:
            console.error(`Error generating ICS: Calendar data for ${pathId} was unexpectedly null after checks.`);
            res.status(500).send('Internal Server Error: Failed to retrieve calendar data.');
        }

    } catch (err) {
        // Catch errors from fetching attempts or ICS generation
        console.error('Error generating ICS:', err);
        // Avoid sending detailed internal errors to the client
        if (err instanceof functions.https.HttpsError) {
            // Use HttpsError status code if available, otherwise default to 500
            res.status(err.httpErrorCode?.status || 500).send(err.message || 'Server error generating ICS');
        } else {
            res.status(500).send('Server error generating ICS');
        }
    }
});
// Helper function for uniqueness check (to avoid repetition)
async function checkIdExists(id) {
    const defaultRef = admin.database().ref(DEFAULT_ROOT).child(id);
    const readonlyRef = admin.database().ref(READONLY_ROOT).child(id);
    const [defaultSnapshot, readonlySnapshot] = await Promise.all([
        defaultRef.once('value'),
        readonlyRef.once('value')
    ]);
    return defaultSnapshot.exists() || readonlySnapshot.exists();
}


exports.createPublicLink = onCall(async (request) => {
    const { sourceCalendarId, customPublicId } = request.data; // Get customPublicId
    let publicViewId = null;

    if (!sourceCalendarId) {
        throw new functions.https.HttpsError('invalid-argument', 'The function must be called with a "sourceCalendarId".');
    }

    try {
        // Check if customPublicId is provided and attempt to use it
        if (customPublicId && typeof customPublicId === 'string' && customPublicId.trim().length > 0) {
            const normalizedId = customPublicId.trim().toLowerCase();

            // Validate: 3+ chars, alphanumeric + hyphen
            if (normalizedId.length < 3) {
                throw new functions.https.HttpsError('invalid-argument', 'Custom ID must be at least 3 characters long.');
            }
            if (!/^[a-z0-9-]+$/.test(normalizedId)) {
                throw new functions.https.HttpsError('invalid-argument', 'Custom ID can only contain letters, numbers, and hyphens.');
            }
            // Optional: Prevent purely numeric IDs if desired
            // if (/^[0-9]+$/.test(normalizedId)) {
            //     throw new functions.https.HttpsError('invalid-argument', 'Custom ID cannot be purely numeric.');
            // }

            // Check Uniqueness across both roots
            const exists = await checkIdExists(normalizedId);
            if (exists) {
                throw new functions.https.HttpsError('already-exists', 'This custom ID is already in use. Please choose another.');
            }

            // If valid and unique, use it
            publicViewId = normalizedId;
            console.log(`Using custom public ID: ${publicViewId} for source ${sourceCalendarId}`);

        } else {
            // Generate random ID if no valid custom ID was provided/successful
            console.log(`Generating random public ID for source ${sourceCalendarId}`);
            publicViewId = await IDService.generateUniquePublicId(); // Existing random generator
            // Double-check the random ID isn't somehow in the main calendars too (highly unlikely but safe)
            const randomExists = await checkIdExists(publicViewId);
            if (randomExists) {
                // If collision (extremely rare), try one more time or throw
                console.warn(`Rare collision detected for random ID ${publicViewId}. Regenerating...`);
                publicViewId = await IDService.generateUniquePublicId();
                const secondRandomExists = await checkIdExists(publicViewId);
                if (secondRandomExists) {
                    throw new functions.https.HttpsError('internal', 'Failed to generate a unique public view ID after retry.');
                }
            }
        }

        // Fetch source calendar data (only if we have a potential ID)
        // Try default root first, then read-only root
        let calendarData = null;
        let sourceCalRef = null;
        let isSourceReadOnly = false;

        try {
            const result = await CalendarService.getCalendarData(sourceCalendarId, false); // isReadOnly = false
            calendarData = result.data;
            sourceCalRef = result.ref;
            console.log(`Found source calendar ${sourceCalendarId} in default root.`);
        } catch (error) {
            if (error.code === 'not-found') {
                console.log(`Source calendar ${sourceCalendarId} not found in default root. Trying read-only root.`);
                try {
                    const result = await CalendarService.getCalendarData(sourceCalendarId, true); // isReadOnly = true
                    calendarData = result.data;
                    sourceCalRef = result.ref; // Note: This ref points to the read-only location
                    isSourceReadOnly = true;
                    console.log(`Found source calendar ${sourceCalendarId} in read-only root.`);
                } catch (innerError) {
                    if (innerError.code === 'not-found') {
                        throw new functions.https.HttpsError('not-found', `Source calendar ${sourceCalendarId} not found in either root.`);
                    }
                    throw innerError; // Re-throw unexpected errors from read-only fetch
                }
            } else {
                throw error; // Re-throw unexpected errors from default fetch
            }
        }

        // Ensure calendarData exists before proceeding (should be guaranteed by catches above)
        if (!calendarData || !sourceCalRef) {
            throw new functions.https.HttpsError('internal', `Failed to retrieve source calendar data for ${sourceCalendarId} unexpectedly.`);
        }

        const publicCalData = JSON.parse(JSON.stringify(calendarData));
        // Important: Remove the publicViewId from the *copied* data if it exists,
        // so read-only calendars don't point to themselves or others.
        if (publicCalData.options && publicCalData.options.publicViewId) {
            delete publicCalData.options.publicViewId;
        }
        // Also remove original ID from copy if needed? For now, keep it for reference.
        // delete publicCalData.id;


        await Promise.all([
            // Only update publicViewId on the *original* source if it was NOT read-only
            isSourceReadOnly ? Promise.resolve() : sourceCalRef.child('options/publicViewId').set(publicViewId),
            admin.database().ref(`${READONLY_ROOT}/${publicViewId}`).set(publicCalData)
        ]);

        console.log(`Successfully created/updated public link. Source: ${sourceCalendarId}, Public ID: ${publicViewId}`);
        return { publicViewId };

    } catch (error) {
        console.error(`Error in createPublicLink for source ${sourceCalendarId}:`, error);
        // Re-throw HttpsError directly, wrap others
        if (error instanceof functions.https.HttpsError) {
            throw error;
        } else {
            // Log the original error for debugging
            console.error('Original error details:', error);
            throw new functions.https.HttpsError('internal', 'An unexpected error occurred while creating the public link.', { originalError: error.message });
        }
    }
});

exports.syncPublicView = onValueUpdated(`/${DEFAULT_ROOT}/{calendarId}`, (event) => {
    const afterData = event.data.after.val();
    const publicViewId = afterData.options?.publicViewId;

    if (!publicViewId) return null;

    const updatedData = JSON.parse(JSON.stringify(afterData));
    return admin.database().ref(`/${READONLY_ROOT}/${publicViewId}`).update(updatedData);
});

/*
// local cleanup task: Update eventIDs to be GUIDs 
// uncomment, run locally:  
// curl -X GET http://localhost:8081/pastecal-web/us-central1/updateEventIds
exports.updateEventIds = functions.https.onRequest(async (req, res) => {
    try {
        const db = admin.database(); // Use this line for Realtime Database
        const calendarsRef = db.ref('/calendars');
        const snapshot = await calendarsRef.once('value');

        const promises = [];

        snapshot.forEach(childSnapshot => {
            const calendarKey = childSnapshot.key; // Get the root node key
            const calendarData = childSnapshot.val();

            // Check if there are events
            if (calendarData.events && calendarData.events.length > 0) {
                let replacedCount = 0; // Counter for replaced IDs

                // Iterate through all events
                calendarData.events.forEach(event => {
                    // Check if the id is a string containing a "-"
                    const isGuid = (id) => typeof id === 'string' && id.includes('-');

                    // Check if the id is not a number and not a GUID
                    if (typeof event.id === 'number' || !isGuid(event.id)) {
                        // Replace the event's id with a GUID
                        event.id = uuidv4();
                        replacedCount++; // Increment the counter
                    }
                });

                // Update the calendar entry in the database
                promises.push(calendarsRef.child(calendarKey).set(calendarData));

                // Log the number of replaced entries for the calendar
                console.log(`Calendar "${calendarKey}" processed: ${replacedCount} event IDs replaced.`);
            }
        });

        await Promise.all(promises); // Wait for all updates to complete
        res.send('Successfully updated event IDs');
    } catch (error) {
        console.error('Error updating event IDs:', error);
        res.status(500).send('Error updating event IDs');
    }
});
*/