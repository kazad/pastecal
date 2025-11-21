export default {
    props: ['timeFormat'],
    emits: ['update:timeFormat', 'close'],
    template: `
        <div class="fixed inset-0 z-[100] flex items-center justify-center bg-black/50" @click.self="$emit('close')">
            <div class="w-full max-w-2xl p-4 text-sm text-gray-800 bg-white rounded-lg shadow-xl border border-gray-200 m-4">
                <div class="flex justify-between items-center mb-4 border-b pb-2">
                    <h2 class="text-lg font-bold">Settings</h2>
                    <button @click="$emit('close')" class="text-gray-500 hover:text-gray-700">✕</button>
                </div>

                <div class="grid md:grid-cols-2 gap-6">
                    <!-- Global Settings -->
                    <div class="bg-gray-50 p-4 rounded-lg shadow-sm border border-gray-200">
                        <h3 class="font-bold text-gray-800 mb-3">Personal Settings</h3>
                        <p class="text-xs text-gray-500 mb-4 italic">Default settings for your device.</p>

                        <div class="space-y-4">
                            <div>
                                <label class="block mb-1 font-medium">Time format</label>
                                <select :value="timeFormat" @change="$emit('update:timeFormat', $event.target.value)"
                                    class="w-full p-2 border border-gray-200 rounded bg-white">
                                    <option value="12">12-hour (1:00 PM)</option>
                                    <option value="24">24-hour (13:00)</option>
                                </select>
                            </div>
                            
                            <!-- Placeholders for other settings matching main app -->
                            <div>
                                <label class="block mb-1 font-medium text-gray-400">First day of week</label>
                                <select disabled class="w-full p-2 border border-gray-200 rounded bg-white text-gray-400">
                                    <option>Sunday</option>
                                </select>
                            </div>
                            <div>
                                <label class="block mb-1 font-medium text-gray-400">Theme</label>
                                <select disabled class="w-full p-2 border border-gray-200 rounded bg-white text-gray-400">
                                    <option>Light</option>
                                </select>
                            </div>
                        </div>
                    </div>
                    
                    <!-- Calendar Specific Placeholders -->
                    <div class="bg-gray-50 p-4 rounded-lg shadow-sm border border-gray-200">
                        <h3 class="font-bold text-gray-800 mb-3">Calendar Settings</h3>
                        <p class="text-xs text-gray-500 mb-4 italic">Settings for everyone viewing this calendar.</p>
                        <div class="text-center text-gray-400 py-8">
                            (Calendar-specific settings coming soon)
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `
};
