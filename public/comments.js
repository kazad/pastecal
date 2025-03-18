// Comments component for PasteCal
// Provides commenting functionality for calendar events

// EventComments component definition
const EventComments = {
    template: `
        <div class="comments-section">
            <h4 class="text-sm font-medium mb-2 comments-header" @click="toggleCommentsCollapsed">
                <span class="flex items-center justify-between w-full cursor-pointer">
                    <div class="flex items-center">
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" 
                             stroke="currentColor" class="w-4 h-4 mr-1.5">
                            <path stroke-linecap="round" stroke-linejoin="round" 
                                  d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 0 1 .865-.501 48.172 48.172 0 0 0 3.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0 0 12 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018Z" />
                        </svg>
                        Comments <span class="text-gray-500">({{ comments.length }})</span>
                        <span class="toggle-icon ml-1 text-gray-500">{{ isCollapsed ? '▶' : '▼' }}</span>
                    </div>
                    <div>
                        <button v-if="!showCommentForm && !isCollapsed" 
                                @click.stop="showCommentForm = true"
                                class="text-blue-500 hover:text-blue-700 text-xs py-0.5 px-2 rounded hover:bg-blue-50 transition-colors">
                            + Add
                        </button>
                    </div>
                </span>
            </h4>
            
            <div v-if="!isCollapsed" class="comments-content">
                <div v-if="comments.length > 0" class="comment-list">
                    <div v-for="(comment, index) in comments" :key="comment.id" class="comment-item">
                        <div class="comment-meta">
                            <span class="comment-author">{{ comment.author || 'Anonymous' }}</span>
                            <div class="flex items-center">
                                <span class="comment-date">{{ formatCommentDate(comment.timestamp) }}</span>
                                <button class="comment-menu ml-2" @click.stop="toggleCommentMenu(index, $event)" title="Comment actions">
                                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" class="w-3.5 h-3.5">
                                        <path fill-rule="evenodd" d="M10.5 6a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Zm0 6a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Zm0 6a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Z" clip-rule="evenodd" />
                                    </svg>
                                </button>
                            </div>
                        </div>
                        <div class="comment-text">{{ comment.text }}</div>
                        
                        <!-- Comment actions menu -->
                        <div v-if="activeCommentMenu === index" class="comment-actions" :style="commentMenuPosition">
                            <div class="comment-action" @click="deleteComment(index)">
                                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" 
                                     stroke="currentColor" class="w-4 h-4 mr-1.5">
                                    <path stroke-linecap="round" stroke-linejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                </svg>
                                Delete
                            </div>
                        </div>
                    </div>
                </div>
                <div v-else class="text-gray-500 text-sm mb-3 text-center">No comments yet.</div>
                
                <div v-if="showCommentForm">
                    <div class="author-input-container" v-if="!rememberedAuthor">
                        <input type="text" 
                            v-model="commentAuthor" 
                            class="author-input" 
                            placeholder="Your name (optional)"
                            @keyup.enter="focusCommentInput">
                        <div class="flex items-center mt-1">
                            <input type="checkbox" id="remember-author" v-model="rememberAuthor" class="mr-1">
                            <label for="remember-author" class="text-xs text-gray-600">Remember my name</label>
                        </div>
                    </div>
                    
                    <div class="new-comment">
                        <input type="text" 
                            v-model="newComment" 
                            placeholder="Add a comment..." 
                            ref="commentInput"
                            @keyup.enter="addComment">
                        <button @click="addComment" class="comment-button">Post</button>
                        <button @click="showCommentForm = false" class="cancel-button">Cancel</button>
                    </div>
                </div>
            </div>
        </div>
    `,
    props: ['eventData'],
    data() {
        return {
            comments: [],
            newComment: '',
            commentAuthor: '',
            rememberAuthor: false,
            rememberedAuthor: '',
            activeCommentMenu: null,
            commentMenuPosition: {
                top: '0px',
                left: '0px'
            },
            showCommentForm: false,
            isCollapsed: false
        }
    },
    created() {
        // Load remembered author if available
        this.rememberedAuthor = localStorage.getItem('pastecal_comment_author') || '';
        if (this.rememberedAuthor) {
            this.commentAuthor = this.rememberedAuthor;
        }

        // Initialize comments from the event data
        this.comments = this.eventData.Comments || [];

        // Show comment form by default if there are no comments
        this.showCommentForm = this.comments.length === 0;

        // Load remembered collapse state
        const storedState = localStorage.getItem('pastecal_comments_collapsed');
        this.isCollapsed = storedState === 'true';
    },
    methods: {
        toggleCommentsCollapsed(event) {
            // Don't toggle if clicking on the add button
            if (event.target.closest('button')) {
                return;
            }

            this.isCollapsed = !this.isCollapsed;

            // If opening and no comments, show the form
            if (!this.isCollapsed && this.comments.length === 0) {
                this.showCommentForm = true;
            }

            // Remember collapsed state
            localStorage.setItem('pastecal_comments_collapsed', this.isCollapsed);
        },

        addComment() {
            if (!this.newComment.trim()) return;

            // Set author - use remembered, current, or "Anonymous"
            const author = this.rememberedAuthor || this.commentAuthor || 'Anonymous';

            // Remember author if checkbox is checked
            if (this.rememberAuthor) {
                localStorage.setItem('pastecal_comment_author', this.commentAuthor);
                this.rememberedAuthor = this.commentAuthor;
            }

            // Create the comment object
            const comment = {
                id: nanoid(8),
                text: this.newComment.trim(),
                author: author,
                timestamp: new Date().toISOString()
            };

            // Add to local array
            this.comments.push(comment);

            // Emit event to parent to update the event data
            this.$emit('update-comments', this.comments);

            // Clear the input
            this.newComment = '';

            // Focus back on the input
            this.$nextTick(() => {
                this.$refs.commentInput.focus();
            });
        },

        deleteComment(index) {
            if (confirm("Delete this comment?")) {
                this.comments.splice(index, 1);
                this.$emit('update-comments', this.comments);
                this.activeCommentMenu = null;
            }
        },

        formatCommentDate(timestamp) {
            const date = new Date(timestamp);
            const now = new Date();
            const diffMs = now - date;
            const diffMins = Math.floor(diffMs / 60000);
            const diffHours = Math.floor(diffMins / 60);
            const diffDays = Math.floor(diffHours / 24);

            if (diffMins < 1) return 'just now';
            if (diffMins < 60) return `${diffMins}m ago`;
            if (diffHours < 24) return `${diffHours}h ago`;
            if (diffDays < 7) return `${diffDays}d ago`;

            // For older comments, show the actual date
            return date.toLocaleDateString();
        },

        toggleCommentMenu(index, event) {
            if (this.activeCommentMenu === index) {
                this.activeCommentMenu = null;
                return;
            }

            this.activeCommentMenu = index;

            // Position the menu near the click
            this.$nextTick(() => {
                const rect = event.target.getBoundingClientRect();
                this.commentMenuPosition = {
                    top: `${rect.bottom + window.scrollY}px`,
                    left: `${rect.left + window.scrollX - 80}px` // Offset to position menu to the left
                };
            });

            // Add a click handler to close menu when clicking outside
            this.addOutsideClickHandler();
        },

        addOutsideClickHandler() {
            setTimeout(() => {
                document.addEventListener('click', this.handleOutsideClick);
            }, 0);
        },

        handleOutsideClick(event) {
            this.activeCommentMenu = null;
            document.removeEventListener('click', this.handleOutsideClick);
        },

        focusCommentInput() {
            this.$refs.commentInput.focus();
        }
    }
};

// Comments initializer - adds the comments component to the SyncFusion event popups
const CommentsInitializer = {
    // Integrates comments with SyncFusion scheduler
    setupCommentsForScheduler(scheduler, app) {
        // Instead of overriding the popupOpen handler, we'll provide a function that can be called
        // from the existing popupOpen handler to add comments
        this.addCommentsToPopup = function (args) {
            console.log('CommentsInitializer: Adding comments to popup', args.type);

            // Only proceed for event viewing popups
            if (args.type === 'QuickInfo' || args.type === 'ViewEventInfo' || args.type === 'Editor') {
                if (args.data) {
                    console.log('CommentsInitializer: Event data found', args.data.Id);

                    // Wait for the popup to fully render, then add the comments component
                    setTimeout(() => {
                        // Remove any existing comments section to avoid duplicates
                        const existingComments = document.getElementById('event-comments-container');
                        if (existingComments) {
                            existingComments.remove();
                            console.log('CommentsInitializer: Removed existing comments section');
                        }

                        let targetElement = null;
                        let insertMethod = 'append'; // Default to append

                        // Handle different popup types
                        if (args.type === 'Editor') {
                            // For Edit Event dialog
                            console.log('CommentsInitializer: Looking for edit dialog elements');

                            // Try to find the description row - we'll insert after it
                            const descriptionRow = document.querySelector('.e-description-row');
                            if (descriptionRow) {
                                console.log('CommentsInitializer: Found description row in Editor');
                                // Get the parent containing all form elements
                                targetElement = descriptionRow.parentNode;
                                // We want to insert after the description row
                                insertMethod = 'afterDescription';
                            } else {
                                // Try to find the footer
                                const footer = document.querySelector('.e-footer-content');
                                if (footer) {
                                    console.log('CommentsInitializer: Found footer in Editor');
                                    targetElement = footer.parentNode;
                                    insertMethod = 'beforeFooter';
                                }
                            }
                        } else if (args.type === 'QuickInfo') {
                            // For quick info popup
                            const popup = document.querySelector('.e-quick-popup-wrapper');
                            if (popup) {
                                const footer = popup.querySelector('.e-popup-footer');
                                if (footer) {
                                    targetElement = footer.parentNode;
                                    console.log('CommentsInitializer: Found QuickInfo popup footer');
                                    insertMethod = 'beforeFooter';
                                } else {
                                    const content = popup.querySelector('.e-popup-content');
                                    if (content) {
                                        targetElement = content;
                                        console.log('CommentsInitializer: Found QuickInfo content area');
                                    }
                                }
                            }
                        } else if (args.type === 'ViewEventInfo') {
                            // For detailed view
                            targetElement = document.querySelector('.e-event-popup .e-description-details');
                            if (targetElement) {
                                console.log('CommentsInitializer: Found description element in ViewEventInfo');
                                targetElement = targetElement.parentNode;
                                insertMethod = 'after';
                            }
                        }

                        // Fallback to any popup element if specific targets not found
                        if (!targetElement) {
                            targetElement = document.querySelector('.e-event-popup') ||
                                document.querySelector('.e-quick-popup-wrapper') ||
                                document.querySelector('.e-dlg-content') ||
                                document.querySelector('#Schedule_dialog_wrapper');

                            console.log('CommentsInitializer: Using fallback popup element',
                                targetElement ? targetElement.className : 'No target found');
                        }

                        if (targetElement) {
                            console.log('CommentsInitializer: Creating comments section, target:',
                                targetElement.className, 'method:', insertMethod);

                            // Create container for comments
                            const commentsContainer = document.createElement('div');
                            commentsContainer.id = 'event-comments-container';
                            commentsContainer.className = 'e-comments-row'; // Add a class for styling

                            // Add custom styling for edit dialog
                            if (args.type === 'Editor') {
                                commentsContainer.style.padding = '0 16px';
                                commentsContainer.style.marginBottom = '16px';
                            }

                            // Insert based on the determined method
                            if (insertMethod === 'beforeFooter') {
                                const footer = targetElement.querySelector('.e-popup-footer') ||
                                    targetElement.querySelector('.e-footer-content');
                                if (footer) {
                                    targetElement.insertBefore(commentsContainer, footer);
                                } else {
                                    targetElement.appendChild(commentsContainer);
                                }
                            } else if (insertMethod === 'afterDescription') {
                                const descriptionRow = targetElement.querySelector('.e-description-row');
                                if (descriptionRow && descriptionRow.nextSibling) {
                                    targetElement.insertBefore(commentsContainer, descriptionRow.nextSibling);
                                } else {
                                    targetElement.appendChild(commentsContainer);
                                }
                            } else {
                                targetElement.appendChild(commentsContainer);
                            }

                            // Mount the comments component
                            try {
                                const commentsComponent = Vue.createApp({
                                    components: {
                                        'event-comments': EventComments
                                    },
                                    template: `
                                        <event-comments 
                                            :event-data="eventData" 
                                            @update-comments="updateComments">
                                        </event-comments>
                                    `,
                                    data() {
                                        return {
                                            eventData: args.data
                                        }
                                    },
                                    methods: {
                                        updateComments(comments) {
                                            // Update the comments on the event
                                            this.eventData.Comments = comments;

                                            // Update the event in the calendar data
                                            app.updateEventComments(this.eventData.Id, comments);
                                        }
                                    }
                                }).mount('#event-comments-container');

                                console.log('CommentsInitializer: Comments component mounted successfully');
                            } catch (e) {
                                console.error('CommentsInitializer: Error mounting comments component', e);
                            }
                        } else {
                            console.error('CommentsInitializer: No suitable target element found');
                        }
                    }, 100); // Increased timeout to ensure popup is fully rendered
                } else {
                    console.error('CommentsInitializer: No event data in popup');
                }
            } else {
                console.log('CommentsInitializer: Not a recognized popup type');
            }
        };

        // Log that the comments feature is ready
        console.log('CommentsInitializer: Comments feature is ready');

        // Add a class to the body to indicate comments are enabled
        document.body.classList.add('comments-enabled');
    }
};

// CSS for comments
const CommentStyles = `
/* Styles for comments feature */
.comments-section {
    margin-top: 15px;
    border-top: 1px solid #eee;
    padding-top: 15px;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Open Sans', 'Helvetica Neue', sans-serif;
}

.comments-header {
    user-select: none;
    cursor: pointer;
    color: #333;
    font-weight: 500;
    display: flex;
    align-items: center;
}

.comments-header:hover {
    color: #03a9f4;
}

.toggle-icon {
    display: inline-block;
    font-size: 0.7em;
    transition: transform 0.2s;
}

.comment-list {
    max-height: 200px;
    overflow-y: auto;
    margin-bottom: 10px;
    scrollbar-width: thin;
    scrollbar-color: #ddd #f5f5f5;
}

.comment-list::-webkit-scrollbar {
    width: 6px;
}

.comment-list::-webkit-scrollbar-track {
    background: #f5f5f5;
    border-radius: 3px;
}

.comment-list::-webkit-scrollbar-thumb {
    background-color: #ddd;
    border-radius: 3px;
}

.comment-item {
    padding: 8px 12px;
    background-color: #f8f8f8;
    border-radius: 8px;
    margin-bottom: 8px;
    font-size: 0.9em;
    box-shadow: 0 1px 2px rgba(0,0,0,0.05);
    transition: background-color 0.2s;
}

.comment-item:hover {
    background-color: #f1f5f9;
}

.comment-meta {
    display: flex;
    justify-content: space-between;
    font-size: 0.8em;
    color: #666;
    margin-bottom: 4px;
}

.comment-author {
    font-weight: 500;
    color: #444;
}

.comment-date {
    color: #888;
}

.comment-text {
    line-height: 1.4;
    color: #333;
    word-break: break-word;
}

.new-comment {
    display: flex;
    gap: 8px;
    margin-top: 10px;
}

.new-comment input {
    flex: 1;
    padding: 8px 10px;
    border: 1px solid #ddd;
    border-radius: 4px;
    font-size: 0.95em;
    transition: border 0.2s;
}

.new-comment input:focus {
    border-color: #03a9f4;
    outline: none;
    box-shadow: 0 0 0 2px rgba(3, 169, 244, 0.1);
}

.new-comment button {
    border-radius: 4px;
    padding: 0 12px;
    cursor: pointer;
    font-size: 0.9em;
    transition: all 0.2s;
}

.new-comment .comment-button {
    background-color: #03a9f4;
    color: white;
    border: none;
    font-weight: 500;
}

.new-comment .comment-button:hover {
    background-color: #0288d1;
}

.new-comment .cancel-button {
    background-color: #f5f5f5;
    color: #666;
    border: 1px solid #ddd;
}

.new-comment .cancel-button:hover {
    background-color: #eee;
}

.author-input-container {
    margin-bottom: 8px;
}

.author-input {
    width: 100%;
    padding: 6px 10px;
    border: 1px solid #ddd;
    border-radius: 4px;
    font-size: 0.9em;
}

.author-input:focus {
    border-color: #03a9f4;
    outline: none;
    box-shadow: 0 0 0 2px rgba(3, 169, 244, 0.1);
}

.comment-menu {
    cursor: pointer;
    color: #999;
    background: none;
    border: none;
    padding: 2px;
    border-radius: 3px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: background-color 0.2s;
}

.comment-menu:hover {
    background-color: #eee;
    color: #666;
}

.comment-actions {
    position: absolute;
    background: white;
    border: 1px solid #ddd;
    border-radius: 4px;
    box-shadow: 0 2px 8px rgba(0,0,0,0.15);
    z-index: 100;
    width: 120px;
    overflow: hidden;
}

.comment-action {
    padding: 8px 12px;
    cursor: pointer;
    color: #666;
    display: flex;
    align-items: center;
    transition: background-color 0.2s;
}

.comment-action:hover {
    background-color: #f1f5f9;
    color: #ef4444;
}

/* Styles for comments in different dialogs */
#Schedule_dialog_wrapper .comments-section {
    padding: 0 16px;
    margin-top: 16px;
    margin-bottom: 16px;
    border-top: 1px solid #eaeaea;
}

.e-quick-popup-wrapper .comments-section {
    padding: 8px;
    margin-top: 8px;
    border-top: 1px solid #eee;
}

.e-comments-row {
    width: 100%;
}

.comments-content {
    animation: fadeIn 0.2s ease-in-out;
}

@keyframes fadeIn {
    from { opacity: 0; transform: translateY(-5px); }
    to { opacity: 1; transform: translateY(0); }
}
`;

// Add comments styles to the document
function addCommentStyles() {
    const styleElement = document.createElement('style');
    styleElement.textContent = CommentStyles;
    document.head.appendChild(styleElement);
}

// Initialize comments when document is loaded
document.addEventListener('DOMContentLoaded', function () {
    addCommentStyles();
}); 