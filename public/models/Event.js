// Event Model Class
// May be created from JSON object or SyncFusion internal calendar event

class Event {
    constructor(options) {
        this.id = options.Id || options.id || Utils.uuidv4();
        this.title = options.Subject || options.text || options.title || "";
        this.description = options.Description || options.description || "";
        this.repeat = options.Recurrence || options.repeat || "";
        this.recurrencerule = options.RecurrenceRule || options.recurrencerule || "";
        this.start = options.start || null;
        this.end = options.end || null;
        this.type = parseInt(options.Type || options.type || 1);

        this.recurrenceID = options.RecurrenceID || options.recurrenceID || null;
        this.recurrenceException = options.RecurrenceException || options.recurrenceException || null;
        this.isAllDay = options.IsAllDay || options.isAllDay || false;

        // for SyncFusion Internal Object
        if (options.StartTime) {
            this.start = new Date(options.StartTime).toISOString() || null;
            this.end = new Date(options.EndTime).toISOString() || null;
        }

        // Normalize epoch-ms numbers (produced by the native renderer's editor/drag
        // paths) to ISO strings — the canonical stored format. Syncfusion parses
        // ISO strings and Dates but throws on raw numbers ("n.getTime is not a function").
        if (typeof this.start === 'number') this.start = new Date(this.start).toISOString();
        if (typeof this.end === 'number') this.end = new Date(this.end).toISOString();

        // Firebase saves fail with undefined properties, ensure they are null instead
        for (let prop in this) {
            if (this[prop] === undefined) {
                this[prop] = null;
            }
        }
    }
}
