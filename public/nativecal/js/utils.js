export const toDateTimeLocalString = (timestamp) => {
    const date = new Date(timestamp);
    const pad = (num) => String(num).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export const formatTime = (timestamp, format = '12', df) => {
    if (format === '12') {
        return df.format(new Date(timestamp), 'h:mm a');
    } else {
        return df.format(new Date(timestamp), 'HH:mm');
    }
};

export const formatDuration = (event, df) => {
    const diff = df.differenceInMinutes(event.end, event.start);
    const h = Math.floor(diff / 60);
    const m = diff % 60;
    return (h > 0 ? `${h}h ` : '') + (m > 0 ? `${m}m` : ''); 
};
