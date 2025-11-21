export default {
    props: ['currentTitle', 'currentView', 'views'],
    emits: ['prev', 'next', 'today', 'change-view'],
    template: `
        <div class="flex justify-between items-center p-3 border-b border-gray-200 bg-white flex-shrink-0">
            <div class="flex items-center gap-4">
                <!-- Date Nav -->
                <div class="flex items-center bg-gray-100 rounded-lg p-0.5">
                    <button @click="$emit('prev')" class="px-2 hover:bg-white rounded-md h-7 flex items-center text-gray-600 text-lg leading-none mb-0.5">&lsaquo;</button>
                    <button @click="$emit('today')" class="px-3 text-xs font-bold hover:bg-white rounded-md h-7 text-gray-700 uppercase tracking-wide">Today</button>
                    <button @click="$emit('next')" class="px-2 hover:bg-white rounded-md h-7 flex items-center text-gray-600 text-lg leading-none mb-0.5">&rsaquo;</button>
                </div>
                <!-- Date Range -->
                <div class="text-xl font-medium text-gray-800">{{ currentTitle }}</div>
            </div>

            <!-- View Switcher -->
            <div class="flex bg-gray-100 rounded-lg p-0.5">
                <button v-for="view in views" 
                    :key="view"
                    @click="$emit('change-view', view)"
                    :class="['px-3 py-1 rounded-md text-xs font-medium transition-all', currentView === view ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700']">
                    {{ view }}
                </button>
            </div>
        </div>
    `
};
