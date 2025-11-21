export default {
    props: ['modelValue', 'colors'], // modelValue is the editorForm
    emits: ['update:modelValue', 'close', 'save', 'delete'],
    template: `
        <div class="fixed inset-0 z-[100] flex items-center justify-center bg-black/50" @click.self="$emit('close')">
            <div class="bg-white rounded-lg shadow-xl w-full max-w-md m-4 overflow-hidden">
                <!-- Header -->
                <div class="px-6 py-4 border-b border-gray-200 flex justify-between items-center">
                    <h2 class="text-xl font-bold text-gray-800">Edit Event</h2>
                    <button @click="$emit('close')" class="text-gray-400 hover:text-gray-600">
                        <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                </div>
                
                <div class="p-6 space-y-5">
                    <!-- Title -->
                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-1">Title</label>
                        <input v-model="modelValue.title" type="text" class="block w-full border-b-2 border-gray-300 focus:border-blue-500 focus:outline-none py-2 text-lg font-medium transition-colors" placeholder="Add title">
                    </div>
                    
                    <!-- Editable Date/Time Inputs -->
                    <div class="grid grid-cols-2 gap-6">
                        <div>
                            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-1">Start</label>
                            <input v-model="modelValue.start" type="datetime-local" class="block w-full rounded border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm">
                        </div>
                         <div>
                            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-1">End</label>
                            <input v-model="modelValue.end" type="datetime-local" class="block w-full rounded border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm">
                        </div>
                    </div>

                    <!-- Options (All day / Timezone) -->
                    <div class="flex items-center gap-6">
                        <label class="flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" class="rounded border-gray-300 text-blue-600 focus:ring-blue-500">
                            <span class="text-sm text-gray-700">All day</span>
                        </label>
                        <label class="flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" class="rounded border-gray-300 text-blue-600 focus:ring-blue-500">
                            <span class="text-sm text-gray-700">Timezone</span>
                        </label>
                    </div>

                    <!-- Repeat -->
                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-1">Repeat</label>
                        <select class="block w-full rounded border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm py-2">
                            <option>Never</option>
                            <option>Daily</option>
                            <option>Weekly</option>
                            <option>Monthly</option>
                            <option>Yearly</option>
                        </select>
                    </div>

                    <!-- Description -->
                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-1">Description</label>
                        <textarea v-model="modelValue.description" rows="3" class="block w-full rounded border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 text-sm" placeholder="Add description..."></textarea>
                    </div>

                    <!-- Color -->
                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">Color</label>
                        <div class="flex gap-3 flex-wrap">
                            <div v-for="(c, i) in colors" :key="i" 
                                 class="w-6 h-6 rounded-full cursor-pointer transition-transform hover:scale-110"
                                 :class="{'ring-2 ring-offset-2 ring-blue-500': modelValue.type === i + 1}"
                                 :style="{backgroundColor: c}"
                                 @click="modelValue.type = i + 1"></div>
                        </div>
                    </div>
                </div>

                <!-- Footer -->
                <div class="px-6 py-4 bg-gray-50 border-t border-gray-200 flex justify-between items-center">
                    <button v-if="modelValue.id" @click="$emit('delete', modelValue.id)" class="text-red-600 hover:text-red-800 text-sm font-medium uppercase tracking-wide hover:bg-red-50 px-3 py-1.5 rounded transition-colors">Delete</button>
                    <div v-else></div> <!-- Spacer -->
                    
                    <div class="flex gap-3">
                        <button @click="$emit('close')" class="px-4 py-2 text-gray-700 hover:bg-gray-200 rounded font-medium text-sm uppercase tracking-wide transition-colors">Cancel</button>
                        <button @click="$emit('save')" class="px-4 py-2 bg-blue-600 text-white rounded font-medium text-sm uppercase tracking-wide hover:bg-blue-700 shadow-sm transition-colors">Save</button>
                    </div>
                </div>
            </div>
        </div>
    `
};
