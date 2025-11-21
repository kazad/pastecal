export default {
    props: ['title'],
    emits: ['toggle-settings', 'edit-title'],
    template: `
        <div class="flex-shrink-0 bg-white border-b border-gray-200 md:border-b-0">
            <!-- Mobile Topbar -->
            <div class="md:hidden flex items-center justify-between p-2">
                <!-- Left: Logo -->
                <div class="flex items-center">
                    <img class="h-8 w-8 mr-1" src="https://pastecal.com/img/pastecal.logo.svg" alt="Logo">
                    <span class="text-blue-500 font-bold text-sm">pastecal</span>
                </div>

                <!-- Center: Title -->
                <div class="absolute left-1/2 transform -translate-x-1/2 font-bold text-gray-800 cursor-pointer"
                     @click="$emit('edit-title')">
                    {{ title }}
                </div>

                <!-- Right: Menu -->
                <button @click="$emit('toggle-settings')" class="p-2 text-gray-500">
                    <svg xmlns="http://www.w3.org/2000/svg" class="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" /></svg>
                </button>
            </div>

            <!-- Desktop Topbar -->
            <div class="hidden md:flex justify-between items-center pb-1 md:pb-3 text-sm">
                <!-- Left: Logo & App Actions -->
                <section class="flex-1 flex items-center min-w-0">
                    <div class="flex items-center h-8 mr-4">
                        <img class="h-8 w-8 mr-1.5 flex-shrink-0" src="https://pastecal.com/img/pastecal.logo.svg" alt="Logo">
                        <div class="flex flex-col leading-none">
                            <span class="text-blue-500 font-bold text-sm tracking-tight">pastecal</span>
                            <span class="text-gray-400 text-[10px] -mt-0.5">no-login calendar</span>
                        </div>
                    </div>
                    
                    <!-- App Icons -->
                    <div class="flex items-center space-x-1">
                        <button class="text-gray-400 hover:text-blue-500 p-1.5 rounded-full transition-colors" title="Help">
                            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                        </button>
                        <button class="text-gray-400 hover:text-blue-500 p-1.5 rounded-full transition-colors" title="Search">
                            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                        </button>
                        <button @click="$emit('toggle-settings')" class="text-gray-400 hover:text-blue-500 p-1.5 rounded-full transition-colors" title="Settings">
                            <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="currentColor" viewBox="0 0 16 16"><path d="M9.405 1.05c-.413-1.4-2.397-1.4-2.81 0l-.1.34a1.464 1.464 0 0 1-2.105.872l-.31-.17c-1.283-.698-2.686.705-1.987 1.987l.169.311c.446.82.023 1.841-.872 2.105l-.34.1c-1.4.413-1.4 2.397 0 2.81l.34.1a1.464 1.464 0 0 1 .872 2.105l-.17.31c-.698 1.283.705 2.686 1.987 1.987l.311-.169a1.464 1.464 0 0 1 2.105.872l.1.34c.413 1.4 2.397 1.4 2.81 0l.1-.34a1.464 1.464 0 0 1-2.105-.872l.31.17c1.283.698 2.686-.705 1.987-1.987l-.169-.311a1.464 1.464 0 0 1-2.105-.872l-.1-.34zM8 10.93a2.929 2.929 0 1 1 0-5.86 2.929 2.929 0 0 1 0 5.858z" /></svg>
                        </button>
                    </div>
                </section>

                <!-- Center: Calendar Title -->
                <section class="flex-1 flex justify-center">
                    <div class="text-lg font-bold text-gray-800 cursor-pointer hover:text-blue-600 transition-colors px-2 py-1 rounded hover:bg-gray-50"
                         @click="$emit('edit-title')">
                        {{ title }}
                    </div>
                </section>

                <!-- Right: Share Actions -->
                <section class="flex-1 flex justify-end items-center">
                    <div class="flex items-center bg-white border border-gray-200 rounded-full px-3 py-1 shadow-sm hover:border-blue-400 cursor-pointer transition-colors group">
                        <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4 text-gray-400 group-hover:text-blue-500 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" /></svg>
                        <div class="text-xs text-gray-500">pastecal.com/<span class="font-bold text-gray-700">native-proto</span></div>
                    </div>
                </section>
            </div>
        </div>
    `
};
