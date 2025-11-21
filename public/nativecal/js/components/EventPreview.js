export default {
    props: ['selectedEventId', 'popupStyle', 'getEventById', 'formatTime', 'df'],
    emits: ['close', 'edit', 'delete'],
    template: `
        <div v-if="selectedEventId" 
             class="fixed z-50 bg-white rounded-lg shadow-xl border border-gray-200 w-80 overflow-hidden"
             :style="popupStyle">
             <!-- Header -->
             <div class="bg-blue-600 px-4 py-3 flex justify-between items-start text-white">
                <h3 class="font-bold text-lg truncate flex-1 mr-2">{{ getEventById(selectedEventId)?.title || '(No Title)' }}</h3>
                <div class="flex items-center gap-1">
                    <button @click="$emit('edit', selectedEventId)" class="p-1 hover:bg-blue-700 rounded transition-colors" title="Edit">
                        <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                    </button>
                    <button @click="$emit('delete', selectedEventId)" class="p-1 hover:bg-blue-700 rounded transition-colors" title="Delete">
                        <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                    </button>
                    <button @click="$emit('close')" class="p-1 hover:bg-blue-700 rounded transition-colors ml-1" title="Close">
                        <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                </div>
             </div>
             <!-- Body -->
             <div class="p-4 bg-white">
                 <div class="flex items-start gap-3 mb-2">
                    <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 text-gray-500 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                    <div class="text-sm text-gray-700" v-if="getEventById(selectedEventId)">
                        <div class="font-medium">{{ df.format(getEventById(selectedEventId).start, 'MMMM d, yyyy') }}</div>
                        <div class="text-gray-500">
                            {{ formatTime(getEventById(selectedEventId).start) }} - {{ formatTime(getEventById(selectedEventId).end) }}
                        </div>
                    </div>
                 </div>
                 <div v-if="getEventById(selectedEventId)?.description" class="flex items-start gap-3 mt-3 pt-3 border-t border-gray-100">
                    <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5 text-gray-500 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h7" /></svg>
                    <div class="text-sm text-gray-600 whitespace-pre-wrap">{{ getEventById(selectedEventId).description }}</div>
                 </div>
             </div>
        </div>
    `
};
