export const enMessages = {
  common: {
    save: 'Save',
    saving: 'Saving…',
    cancel: 'Cancel',
    confirm: 'Confirm',
    delete: 'Delete',
    edit: 'Edit',
    close: 'Close',
    back: 'Back',
    loading: 'Loading…',
    copyLink: 'Copy link',
    copiedLink: 'Copied link',
    signInWithGithub: 'Sign in with GitHub',
    signOut: 'Sign out',
    tryAgain: 'Try again',
    yes: 'Yes',
    no: 'No',
    enabled: 'Enabled',
    disabled: 'Disabled',
    publicLabel: 'Public',
    defaultLabel: 'Default',
    adminLabel: 'Admin',
    blockedLabel: 'Blocked',
    block: 'Block',
    unblock: 'Unblock',
  },
  nav: {
    home: 'Home',
    writing: 'Blog',
    gallery: 'Gallery',
    search: 'Search',
    admin: 'Admin',
    openNavigation: 'Open navigation',
    siteSections: 'Site sections',
    mainNav: 'Main',
    allSections: 'All sections',
    theme: 'Theme',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeSystem: 'System',
    language: 'Language',
    localeAuto: 'Auto (Browser)',
    localeEn: 'English',
    localeZh: '简体中文',
  },
  admin: {
    sectionsNav: 'Admin sections',
    overview: 'Overview',
    posts: 'Posts',
    comments: 'Comments',
    media: 'Media',
    settings: 'Settings',
    guide: 'Guide',
    importMarkdown: 'Import Markdown',
    newDraft: 'New draft',
    adminMenu: 'Admin menu',
    accountMenu: 'Account menu',
    accountRestricted: 'Account restricted',
    signedInWithGithub: 'Signed in with GitHub',
    memberTitle: 'Member account',
    memberDescription:
      'Your GitHub account is signed in for reading, commenting, and public AI chat, and does not have administrator access to the management workspace.',
    backToHome: 'Back to homepage',
    switchAdminAccount: 'Sign in with another account',
    signOutFailed: 'Could not sign out right now. Please try again.',
    settingsNav: 'Settings sections',
    settingsSite: 'Site',
    settingsHomepage: 'Homepage',
    settingsStorage: 'Storage',
    settingsAgent: 'Agent',
    settingsTitle: 'Settings',
  },
  blog: {
    title: 'Blog',
    allPosts: 'All posts',
    editThisPost: 'Edit this post',
    tableOfContents: 'On this page',
    noPublishedPosts: 'No published posts yet.',
  },
  gallery: {
    title: 'Gallery',
    allPhotos: 'All photos',
    manageGallery: 'Manage gallery',
    noPublishedWorks: 'No photos yet.',
  },
  comments: {
    heading: 'Comments',
    empty: 'No curated comments yet.',
    signInPrompt:
      'Sign in with GitHub to leave a comment. New comments are visible to you and the author right away, and appear publicly once curated.',
    blockedNotice: 'Your account has been restricted from posting comments.',
    composerPlaceholder: 'Write a comment in plain text…',
    composerLabel: 'Write a comment',
    adminComposerHint: 'Published immediately as author · Ctrl/Cmd+Enter to post',
    memberComposerHint: 'Plain text only · visible to you & author immediately · curated to public',
    postButton: 'Post comment',
    replyButton: 'Reply',
    sendReplyButton: 'Send reply',
    replyPlaceholder: (name: string) => `Reply to @${name}…`,
    replyingToBadge: (name: string) => `@${name}`,
    editButton: 'Edit',
    editLabel: 'Edit comment',
    featureButton: 'Feature',
    hideButton: 'Hide',
    deleteConfirmTitle: 'Delete this comment?',
    deleteConfirmDescription: 'This permanently deletes the comment and any replies under it.',
    authorBadge: 'Author',
    statusHidden: 'Hidden',
    statusPendingAdmin: 'Pending review',
    statusPendingMember: 'Visible to you & author',
    submittedPublished: 'Comment published.',
    submittedPending: 'Comment submitted. It is visible to you and the author now, and becomes public once curated.',
    updatedAdmin: 'Comment updated.',
    updatedMember: 'Comment updated and moved back to pending curation.',
    deletedMessage: 'Comment deleted.',
    moderatedPublished: 'Comment curated and published.',
    moderatedHidden: 'Comment hidden.',
    moderatedPending: 'Comment moved to pending.',
    rateLimited: (seconds: number) => `You are commenting too quickly. Please wait ${seconds}s.`,
    blockedAction: 'Your account has been restricted from commenting.',
    postNotFound: 'This post does not exist or is not published.',
    parentNotFound: 'The comment you are replying to no longer exists.',
    parentUnavailable: 'You cannot reply to this comment.',
    forbiddenEdit: 'You can only edit your own comments.',
    hiddenNoEdit: 'Hidden comments cannot be edited.',
    forbiddenDelete: 'You do not have permission to delete this comment.',
    notFound: 'Comment not found or already removed.',
    invalidBody: 'Enter a comment between 1 and 2000 characters.',
    signInRequired: 'Sign in with GitHub first.',
    adminRequired: 'Sign in as admin first.',
  },
  commentsAdmin: {
    title: 'Comments',
    description: 'Review pending visitor comments, feature them publicly, hide spam, or manage user access.',
    backToPosts: 'Back to Posts',
    filterPending: (count: number) => `Pending (${count})`,
    filterPublished: (count: number) => `Published (${count})`,
    filterHidden: (count: number) => `Hidden (${count})`,
    filterAll: (count: number) => `All (${count})`,
    publishButton: 'Publish',
    setPendingButton: 'Set pending',
    hideButton: 'Hide',
    blockUserButton: 'Block user',
    unblockUserButton: 'Unblock user',
    replyBadge: 'Reply',
    empty: 'No comments in this filter.',
    blockConfirmTitle: (name: string) => `Block ${name}?`,
    blockConfirmDescription: 'Blocked users cannot post comments or use the public AI assistant.',
    blockedFeedback: (name: string) => `Blocked ${name}.`,
    unblockedFeedback: (name: string) => `Unblocked ${name}.`,
  },
  agent: {
    drawerTitle: 'Agent assistant',
    loadingAssistant: 'Loading assistant…',
    adminDescContext: (mode: 'editing' | 'reading', shortId: string) =>
      `Current ${mode === 'editing' ? 'editor' : 'article'} context: ${shortId}`,
    adminDescSite: 'Read drafts, match media assets, and propose draft saves across any page.',
    publicDescContext: (shortId: string) =>
      `Reading context: ${shortId} · read-only published site assistant.`,
    publicDescSite: 'Ask about published posts, gallery works, or author profile in read-only mode.',
    guestSignInTitle: 'Sign in to use the site assistant',
    guestSignInDesc:
      'Sign in with your GitHub account to chat with public read-only models about published articles, gallery works, and projects.',
    blockedTitle: 'AI chat access restricted',
    blockedDesc: 'Your account has been restricted by the site administrator from using the AI assistant.',
    newConversation: 'New conversation',
    newChat: 'New chat',
    history: 'History',
    recentConversations: 'Recent conversations',
    savedConversations: 'Saved conversations',
    noSavedConversations: 'No saved conversations.',
    messageCount: (count: number) => `${count} messages`,
    deleteConversationConfirmTitle: 'Delete this conversation?',
    deleteConversationConfirmDesc: 'This removes the saved conversation history and run records.',
    loadConversationFailed: 'Could not load conversation. Please try again.',
    deleteConversationFailed: 'Could not delete conversation. Please try again.',
    modeAuthor: 'Draft-safe Author Mode',
    modePublic: 'Read-Only Site Mode',
    siteContext: 'Site context',
    siteAssistant: 'Site assistant',
    quotaSummary: (remReq: number, maxReq: number, remTokens: string) =>
      `${remReq}/${maxReq} reqs · ${remTokens} tokens left`,
    unconfiguredAdminPrefix: 'No enabled AI provider or model is configured yet.',
    unconfiguredAdminLink: 'Configure in Settings → Agent',
    unconfiguredPublic: 'Public AI chat is currently disabled or no public model is selected yet.',
    promptPublic: 'Ask about published posts, gallery, or projects…',
    promptAdmin: 'Ask about drafts, media, or paste an image…',
    promptUnavailablePublic: 'Public assistant is unavailable right now…',
    promptUnavailableAdmin: 'Configure database and AI provider first…',
    attachmentsDisabledPublic: 'File attachments are disabled in public mode.',
    selectModel: 'Select model',
    searchModelsPlaceholder: 'Filter enabled models…',
    noModelsFound: 'No enabled models found.',
    enabledModelsHeading: 'Enabled models',
    reasoningTag: 'reasoning',
    unconfiguredModel: 'Unconfigured',
    emptyPublicContext: 'Ask the assistant about this published article or related site content:',
    emptyPublicSite: 'Ask the assistant about published articles, gallery items, or site profile:',
    emptyAdminContext: 'Ask the assistant to review this draft, suggest media, or propose edits:',
    emptyAdminSite: 'Ask the assistant to inspect drafts, match media assets, or draft a new post for your approval:',
    adminSuggestions: [
      'List all posts including drafts and unpublished changes',
      'Browse ready media assets and suggest images for a technical article',
      'Draft a new article outline on Nimora Agent Harness and request save approval',
    ] as readonly string[],
    publicSuggestions: [
      'Summarize the published blog posts on this site by topic',
      'Introduce the author profile, key projects, and work experience',
      'What works are currently published in the gallery?',
    ] as readonly string[],
    adminContextSuggestions: (postId: string) => [
      `Read the draft (${postId}) and suggest structural improvements`,
      'Find suitable images in the media library for this post with Markdown syntax',
      `Polish the opening of post (${postId}) and propose saving via save_post_draft`,
    ],
    publicContextSuggestions: (postId: string) => [
      `Read post (${postId}) and summarize its key takeaways`,
      'Explain the core concepts mentioned in this article using published site content',
      'What other published articles on this site relate to this topic?',
    ],
    quotaBlocked: 'Your account has been restricted from using the AI assistant.',
    quotaDisabled: 'Public AI chat is currently disabled.',
    quotaInFlight: 'Your previous reply is still generating. Please wait until it finishes.',
    quotaCooldown: (seconds: number) => `Sending too quickly. Please wait ${seconds}s.`,
    quotaRequestsExhausted: (limit: number) =>
      `Daily request limit (${limit}) reached. Resets at 00:00 UTC.`,
    quotaTokensExhausted: (limit: number) =>
      `Daily token limit (${limit}) reached. Resets at 00:00 UTC.`,
    quotaInitFailed: 'Could not initialize daily quota record. Please try again.',
    toolStatusNeedsApproval: 'Needs approval',
    toolStatusSubmitted: 'Approval submitted',
    toolStatusDone: 'Done',
    toolStatusFailed: 'Failed',
    toolStatusDeclined: 'Declined',
    toolStatusRunning: 'Running…',
    toolInput: 'Input',
    toolOutput: 'Output',
    approveSaveDraft: 'Approve & save draft',
    deny: 'Deny',
    denyReason: 'Author declined to save this draft.',
    createdDraft: 'Created draft',
    savedDraft: 'Saved draft',
    openInEditor: 'Open in editor',
    revisionHistory: 'Revision history',
    stoppedByUser: 'Generation stopped by user.',
    requestFailed: 'Agent request failed. Check your API configuration and try again.',
    voiceInput: 'Voice input',
    attachFiles: 'Attach',
    attachFilesTooltip: 'Attach images or text files',
    pendingAttachments: 'Pending attachments',
    removeAttachment: (name: string) => `Remove ${name}`,
    deleteConversation: (title: string) => `Delete conversation ${title}`,
    noSavedConversationsSidebar: 'No saved conversations yet. Send a message to create one.',
    conversationHistory: 'Conversation history',
    dbNotConfiguredPrefix: 'Database (',
    dbNotConfiguredSuffix: ') is not configured.',
    details: 'Details',
    hideDetails: 'Hide details',
    contextLabel: 'Context:',
    protocolLabel: 'Protocol:',
    attachedImageAlt: 'Attached image',
    attachmentPreviewAlt: 'Attachment preview',
  },
  siteSettings: {
    defaultLocaleLabel: 'Default site language',
    defaultLocaleHint: 'Used when visitors have not explicitly chosen a language.',
    importConfirmTitle: 'Overwrite site configuration?',
    importConfirmDescription:
      'Importing site.json replaces your current site info, profile, projects, and work experience.',
    importConfirmAction: 'Import & overwrite',
  },
  agentSettings: {
    officialProviders: 'Official providers',
    thirdPartyProviders: 'Third-party providers',
    models: 'Models',
    visitorQuotaTitle: 'Visitor AI & Quota',
    visitorQuotaDesc:
      'Control whether signed-in GitHub visitors can chat with read-only public models and configure daily PostgreSQL quotas.',
    visitorQuotaEnable: 'Enable public read-only AI assistant for signed-in visitors',
    dailyRequests: 'Daily requests / user',
    dailyTokens: 'Daily tokens / user',
    maxSteps: 'Max tool steps / run',
    cooldownSeconds: 'Cooldown (seconds)',
    saveQuotaPolicy: 'Save quota policy',
    signedInUsers: 'Signed-in users',
    noSignedInUsers: 'No signed-in users yet.',
    recentRuns: 'Recent runs',
    noRunsYet: 'No runs yet.',
    deleteProviderTitle: (name: string) => `Delete provider ${name}?`,
    deleteProviderDesc: 'This deletes the provider and all of its configured models.',
    deleteModelTitle: (label: string) => `Remove model ${label}?`,
    deleteModelDesc: 'This removes the model from your configured list.',
    quotaSaved: 'Visitor AI quota policy saved.',
    providerSaved: 'Provider settings saved.',
    providerDeleted: 'Provider and associated models deleted.',
    modelsImported: 'Selected models imported.',
    defaultModelSet: 'Default model updated.',
    modelRemoved: 'Model removed.',
    encryptionMissing: 'AUTH_SECRET is not configured, so provider API keys cannot be saved.',
    configuredBadge: 'Configured',
    disabledBadge: 'Disabled',
    apiKeysLink: 'API keys',
    enabledLabel: 'Enabled',
    fetchModels: 'Fetch',
    saveProviderBtn: 'Save',
    addProvider: 'Add provider',
    defaultEndpoint: 'Default endpoint',
    editProviderTitle: (name: string) => `Edit ${name}`,
    addThirdPartyProvider: 'Add third-party provider',
    close: 'Close',
    providerName: 'Provider name',
    protocol: 'Protocol',
    baseUrl: 'Base URL',
    apiKeyLabel: 'API Key',
    addBtn: 'Add',
    statelessStoreLabel: 'Stateless / non-storing (zero-data-retention compatibility)',
    testConnection: 'Test & fetch models',
    saveProviderFull: 'Save provider',
    discoveredModelsCount: (count: number) => `${count} models`,
    importingModels: 'Importing…',
    importSelectedCount: (count: number) => `Import (${count})`,
    providerLabel: 'Provider',
    modelIdLabel: 'Model ID',
    displayLabel: 'Display label',
    optionalPlaceholder: 'Optional',
    reasoningLabel: 'Reasoning',
    publicAccessLabel: 'Public',
    defaultBadge: 'Default',
    setDefault: 'Set default',
    removeBtn: 'Remove',
    noModelsYet: 'No models configured yet.',
    adminBadge: 'Admin',
    blockedBadge: 'Blocked',
    blockUserBtn: 'Block',
    unblockUserBtn: 'Unblock',
    blockUserTitle: (name: string) => `Restrict ${name}?`,
    blockUserDesc: 'Restricted accounts cannot post comments or use the public AI assistant.',
    blockedUserFeedback: (name: string) => `Blocked ${name}.`,
    unblockedUserFeedback: (name: string) => `Unblocked ${name}.`,
    runsModel: 'Model',
    runsSteps: 'Steps',
    runsTokens: 'Tokens (in / out)',
    runsStoppedBy: 'Stopped by',
    runsTime: 'Time',
    savedNamedFeedback: (name: string) => `Saved ${name}.`,
    addedModelFeedback: (modelId: string) => `Added ${modelId}.`,
    unexpectedActionError: 'Operation failed unexpectedly. Please try again.',
  },
  posts: {
    deleteLocalCopyTitle: 'Discard local recovery copy?',
    deleteLocalCopyDesc: 'This removes this browser’s unsaved recovery copy for the current session.',
    listDescription: 'Drafts and published posts.',
    noPostsYet: 'No posts yet.',
    statusDraft: 'Draft',
    statusPublished: 'Published',
    statusModified: 'Unpublished changes',
    updatedAt: (date: string) => `Updated ${date}`,
    viewPublished: 'View published',
  },
  searchPage: {
    title: 'Search',
    description: 'Search across published blog posts and gallery photos.',
    queryLabel: 'Search query',
    placeholder: 'Search articles, locations, captions...',
    submit: 'Search',
    filterLabel: 'Filter results',
    scopeAll: 'All',
    scopePosts: 'Posts',
    scopeGallery: 'Gallery',
    typePost: 'Post',
    typeGallery: 'Gallery',
    idleHint: 'Type keywords to search across published articles and gallery photos.',
    noResults: (q: string) => `No results matched “${q}”.`,
  },
  editor: {
    toolbarLabel: 'Markdown formatting',
    modeLive: 'Live',
    modeSplit: 'Split',
    modePreview: 'Preview',
    undo: 'Undo',
    redo: 'Redo',
    heading2: 'Heading 2',
    heading3: 'Heading 3',
    bold: 'Bold',
    italic: 'Italic',
    strikethrough: 'Strikethrough',
    inlineCode: 'Inline code',
    link: 'Link',
    bulletList: 'Bullet list',
    orderedList: 'Ordered list',
    taskList: 'Task list',
    quote: 'Quote',
    calloutNote: 'Note callout',
    codeBlock: 'Code block',
    table: 'Table',
    mathBlock: 'Math block',
    mermaidBlock: 'Mermaid diagram',
    divider: 'Divider',
    slashMenuLabel: 'Insert Markdown block',
    slashHint: 'Type / at line start for blocks · drop or paste images',
    uploadingImage: 'Uploading pasted image…',
    uploadImageFailed: 'Could not upload pasted or dropped image.',
    unsupportedImageType: 'Unsupported image format.',
    editInline: 'Edit inline',
    exitInline: 'Exit inline editor',
    loadingInlineEditor: 'Loading inline editor…',
    openAdminWorkspace: 'Full admin workspace',
    saveDraftBtn: 'Save draft',
    publishBtn: 'Publish',
    titleLabel: 'Title',
    descriptionLabel: 'Description',
    bodyLabel: 'Body',
    titlePlaceholder: 'Untitled post',
    descriptionPlaceholder: 'Optional short summary…',
  },
}

export type Messages = {
  common: { [K in keyof typeof enMessages.common]: string }
  nav: { [K in keyof typeof enMessages.nav]: string }
  admin: { [K in keyof typeof enMessages.admin]: string }
  blog: { [K in keyof typeof enMessages.blog]: string }
  gallery: { [K in keyof typeof enMessages.gallery]: string }
  comments: {
    heading: string
    empty: string
    signInPrompt: string
    blockedNotice: string
    composerPlaceholder: string
    composerLabel: string
    adminComposerHint: string
    memberComposerHint: string
    postButton: string
    replyButton: string
    sendReplyButton: string
    replyPlaceholder: (name: string) => string
    replyingToBadge: (name: string) => string
    editButton: string
    editLabel: string
    featureButton: string
    hideButton: string
    deleteConfirmTitle: string
    deleteConfirmDescription: string
    authorBadge: string
    statusHidden: string
    statusPendingAdmin: string
    statusPendingMember: string
    submittedPublished: string
    submittedPending: string
    updatedAdmin: string
    updatedMember: string
    deletedMessage: string
    moderatedPublished: string
    moderatedHidden: string
    moderatedPending: string
    rateLimited: (seconds: number) => string
    blockedAction: string
    postNotFound: string
    parentNotFound: string
    parentUnavailable: string
    forbiddenEdit: string
    hiddenNoEdit: string
    forbiddenDelete: string
    notFound: string
    invalidBody: string
    signInRequired: string
    adminRequired: string
  }
  commentsAdmin: {
    title: string
    description: string
    backToPosts: string
    filterPending: (count: number) => string
    filterPublished: (count: number) => string
    filterHidden: (count: number) => string
    filterAll: (count: number) => string
    publishButton: string
    setPendingButton: string
    hideButton: string
    blockUserButton: string
    unblockUserButton: string
    replyBadge: string
    empty: string
    blockConfirmTitle: (name: string) => string
    blockConfirmDescription: string
    blockedFeedback: (name: string) => string
    unblockedFeedback: (name: string) => string
  }
  agent: {
    drawerTitle: string
    loadingAssistant: string
    adminDescContext: (mode: 'editing' | 'reading', shortId: string) => string
    adminDescSite: string
    publicDescContext: (shortId: string) => string
    publicDescSite: string
    guestSignInTitle: string
    guestSignInDesc: string
    blockedTitle: string
    blockedDesc: string
    newConversation: string
    newChat: string
    history: string
    recentConversations: string
    savedConversations: string
    noSavedConversations: string
    messageCount: (count: number) => string
    deleteConversationConfirmTitle: string
    deleteConversationConfirmDesc: string
    loadConversationFailed: string
    deleteConversationFailed: string
    modeAuthor: string
    modePublic: string
    siteContext: string
    siteAssistant: string
    quotaSummary: (remReq: number, maxReq: number, remTokens: string) => string
    unconfiguredAdminPrefix: string
    unconfiguredAdminLink: string
    unconfiguredPublic: string
    promptPublic: string
    promptAdmin: string
    promptUnavailablePublic: string
    promptUnavailableAdmin: string
    attachmentsDisabledPublic: string
    selectModel: string
    searchModelsPlaceholder: string
    noModelsFound: string
    enabledModelsHeading: string
    reasoningTag: string
    unconfiguredModel: string
    emptyPublicContext: string
    emptyPublicSite: string
    emptyAdminContext: string
    emptyAdminSite: string
    adminSuggestions: readonly string[]
    publicSuggestions: readonly string[]
    adminContextSuggestions: (postId: string) => string[]
    publicContextSuggestions: (postId: string) => string[]
    quotaBlocked: string
    quotaDisabled: string
    quotaInFlight: string
    quotaCooldown: (seconds: number) => string
    quotaRequestsExhausted: (limit: number) => string
    quotaTokensExhausted: (limit: number) => string
    quotaInitFailed: string
    toolStatusNeedsApproval: string
    toolStatusSubmitted: string
    toolStatusDone: string
    toolStatusFailed: string
    toolStatusDeclined: string
    toolStatusRunning: string
    toolInput: string
    toolOutput: string
    approveSaveDraft: string
    deny: string
    denyReason: string
    createdDraft: string
    savedDraft: string
    openInEditor: string
    revisionHistory: string
    stoppedByUser: string
    requestFailed: string
    voiceInput: string
    attachFiles: string
    attachFilesTooltip: string
    pendingAttachments: string
    removeAttachment: (name: string) => string
    deleteConversation: (title: string) => string
    noSavedConversationsSidebar: string
    conversationHistory: string
    dbNotConfiguredPrefix: string
    dbNotConfiguredSuffix: string
    details: string
    hideDetails: string
    contextLabel: string
    protocolLabel: string
    attachedImageAlt: string
    attachmentPreviewAlt: string
  }
  siteSettings: { [K in keyof typeof enMessages.siteSettings]: string }
  agentSettings: {
    officialProviders: string
    thirdPartyProviders: string
    models: string
    visitorQuotaTitle: string
    visitorQuotaDesc: string
    visitorQuotaEnable: string
    dailyRequests: string
    dailyTokens: string
    maxSteps: string
    cooldownSeconds: string
    saveQuotaPolicy: string
    signedInUsers: string
    noSignedInUsers: string
    recentRuns: string
    noRunsYet: string
    deleteProviderTitle: (name: string) => string
    deleteProviderDesc: string
    deleteModelTitle: (label: string) => string
    deleteModelDesc: string
    quotaSaved: string
    providerSaved: string
    providerDeleted: string
    modelsImported: string
    defaultModelSet: string
    modelRemoved: string
    encryptionMissing: string
    configuredBadge: string
    disabledBadge: string
    apiKeysLink: string
    enabledLabel: string
    fetchModels: string
    saveProviderBtn: string
    addProvider: string
    defaultEndpoint: string
    editProviderTitle: (name: string) => string
    addThirdPartyProvider: string
    close: string
    providerName: string
    protocol: string
    baseUrl: string
    apiKeyLabel: string
    addBtn: string
    statelessStoreLabel: string
    testConnection: string
    saveProviderFull: string
    discoveredModelsCount: (count: number) => string
    importingModels: string
    importSelectedCount: (count: number) => string
    providerLabel: string
    modelIdLabel: string
    displayLabel: string
    optionalPlaceholder: string
    reasoningLabel: string
    publicAccessLabel: string
    defaultBadge: string
    setDefault: string
    removeBtn: string
    noModelsYet: string
    adminBadge: string
    blockedBadge: string
    blockUserBtn: string
    unblockUserBtn: string
    blockUserTitle: (name: string) => string
    blockUserDesc: string
    blockedUserFeedback: (name: string) => string
    unblockedUserFeedback: (name: string) => string
    runsModel: string
    runsSteps: string
    runsTokens: string
    runsStoppedBy: string
    runsTime: string
    savedNamedFeedback: (name: string) => string
    addedModelFeedback: (modelId: string) => string
    unexpectedActionError: string
  }
  posts: {
    deleteLocalCopyTitle: string
    deleteLocalCopyDesc: string
    listDescription: string
    noPostsYet: string
    statusDraft: string
    statusPublished: string
    statusModified: string
    updatedAt: (date: string) => string
    viewPublished: string
  }
  searchPage: {
    title: string
    description: string
    queryLabel: string
    placeholder: string
    submit: string
    filterLabel: string
    scopeAll: string
    scopePosts: string
    scopeGallery: string
    typePost: string
    typeGallery: string
    idleHint: string
    noResults: (q: string) => string
  }
  editor: { [K in keyof typeof enMessages.editor]: string }
}
