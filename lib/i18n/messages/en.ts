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
    export: 'Export',
    adminRequired: 'Sign in as admin first.',
    operationFailed: 'Operation failed. Please try again.',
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
    preferences: 'Preferences',
    resetToDefault: 'Reset to default',
    accentColor: 'Accent color',
    accentNeutral: 'Neutral',
    accentModeLabel: 'Accent mode',
    accentModeNeutral: 'Neutral',
    accentModeHue: 'Hue',
    accentHueSlider: 'Accent hue angle',
    accentResetSiteDefault: 'Follow site default',
    accentFollowingDefault: 'Site default',
    reducedMotion: 'Reduced motion',
    motionSystem: 'System',
    motionReduce: 'On',
    motionNormal: 'Off',
    language: 'Language',
    localeAuto: 'Auto (Browser)',
  },
  admin: {
    overview: 'Overview',
    backToOverview: 'Back to overview',
    posts: 'Posts',
    comments: 'Comments',
    media: 'Media',
    mediaAndGallery: 'Media & Gallery',
    settings: 'Settings',
    guide: 'Guide',
    importMarkdown: 'Import Markdown',
    overviewDesc: 'Content inventory, storage & AI readiness, and recent workspace activity.',
    overviewSummaryLabel: 'Content summary',
    overviewMetricsLabel: 'Content & community metrics',
    overviewStatusLabel: 'System & service status',
    overviewPostsDetail: (published: number, pendingDrafts: number) =>
      `${published} published · ${pendingDrafts} with draft changes`,
    overviewMediaDetail: (totalGallery: number, publishedGallery: number) =>
      `${totalGallery} gallery entries (${publishedGallery} published)`,
    overviewCommentsDetail: (pending: number) =>
      pending > 0 ? `${pending} awaiting curation` : 'All caught up',
    overviewPendingBadge: (pending: number) => `${pending} pending`,
    overviewStorageTitle: 'Media storage',
    overviewStorageLocal: 'Local disk',
    overviewStorageNotConfigured: 'Not configured',
    overviewStorageDetail: (providerLabel: string) => `Runtime: ${providerLabel}`,
    overviewAgentTitle: 'AI Assistant',
    overviewAgentDetail: (providers: number, enabledModels: number) =>
      `${providers} providers · ${enabledModels} enabled models`,
    overviewAgentPublicOn: 'Public on',
    overviewAgentAdminOnly: 'Admin only',
    overviewAgentTripped: 'Circuit tripped',
    overviewRuntimeTitle: 'Runtime & accounts',
    overviewRuntimeUsers: (count: number) => `${count} ${count === 1 ? 'account' : 'accounts'}`,
    overviewRuntimeDetail: (deployMode: string, providerLabel: string) =>
      `${deployMode} · ${providerLabel}`,
    overviewKeyReady: 'Key ready',
    overviewKeyMissing: 'Key missing',
    recentPostsTitle: 'Recent posts',
    managePostsLink: 'Manage posts',
    noPostsYet: 'No posts yet.',
    recentRunsTitle: 'Recent agent runs',
    agentSettingsLink: 'Agent settings',
    noRunsYet: 'No agent runs recorded yet.',
    runStats: (steps: number, tokens: number) => `${steps} steps · ${tokens} tok`,
    newDraft: 'New draft',
    workspaceBadge: 'Admin',
    adminNav: 'Admin navigation',
    openAdminNav: 'Open admin navigation',
    enterAdmin: 'Admin dashboard',
    viewSite: 'View site',
    adminRoleLabel: 'Site administrator',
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
    signingIn: 'Signing in…',
    signingOut: 'Signing out…',
    continueWithGithub: 'Continue with GitHub',
    signInFailed: 'GitHub sign-in could not be completed. Please try signing in again.',
    signOutCompleteFailed: 'Could not complete sign-out. Please try again.',
    settingsNav: 'Settings sections',
    settingsSite: 'Site',
    settingsPreferences: 'Preferences',
    settingsAgent: 'Agent',
    settingsAccess: 'Access',
    settingsSystem: 'System',
    settingsTitle: 'Settings',
  },
  blog: {
    title: 'Blog',
    allPosts: 'All posts',
    editThisPost: 'Edit this post',
    tableOfContents: 'On this page',
    contentsShort: 'Contents',
    openTocDrawer: 'Open table of contents',
    pageDockLabel: 'Article quick actions',
    shareShort: 'Share',
    shareCopiedShort: 'Copied',
    commentsCountLabel: (count: number) => `${count} ${count === 1 ? 'comment' : 'comments'}`,
    discussionSummary: (count: number) =>
      count === 0
        ? 'Discussion · No curated comments yet'
        : `Discussion · ${count} ${count === 1 ? 'comment' : 'comments'}`,
    openCommentsDrawer: 'View & comment',
    noPublishedPosts: 'No published posts yet.',
    connectionsTitle: 'Connections',
    connectionMutual: 'Mutual',
    connectionOutgoing: 'Mentioned',
    connectionIncoming: 'Mentions this',
    postNavigationLabel: 'Adjacent posts',
    newerPost: 'Newer',
    olderPost: 'Older',
    noNewerPost: 'Already the latest',
    noOlderPost: 'Already the earliest',
  },
  gallery: {
    title: 'Gallery',
    allPhotos: 'All photos',
    manageGallery: 'Manage gallery',
    noPublishedWorks: 'No photos yet.',
    backToGallery: 'Back to gallery',
    openDetailPage: 'Open detail page',
    previousPhoto: 'Previous photo',
    nextPhoto: 'Next photo',
    closeLightbox: 'Close lightbox',
    previewItem: (title: string) => `Preview ${title}`,
    takenAtLabel: (date: string) => `Taken ${date}`,
    publishedAtLabel: (date: string) => `Published ${date}`,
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
    guestPublicModelsAvailable: (models: string[]) =>
      `Available public models: ${models.join(', ')}`,
    guestPublicModelsReady: 'Public read-only models are available.',
    guestNoPublicModels: 'No public models are available right now.',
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
    diffUpdateExisting: 'Update existing draft',
    diffCreateNew: 'Create new draft',
    diffPostId: 'Post ID:',
    diffExpectedRevision: 'Expected revision:',
    diffLineStats: (added: number, removed: number) => `+${added} / -${removed} lines`,
    diffWas: (value: string) => `(was: ${value})`,
    diffUntitled: 'Untitled',
    diffEmptySummary: '(empty summary)',
    diffEmpty: 'empty',
    diffPreviewLabel: 'Draft diff preview',
    diffTruncated: 'Showing the first changes for a large article; open in editor after approval to inspect the full text.',
    diffNewDraftPreviewSummary: (chars: number) =>
      `${chars.toLocaleString()} chars total — open in editor after approval to review the full body.`,
    diffBodyUnchanged: 'Body text is unchanged.',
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
    unconfiguredModel: 'Unconfigured',
    reasoningEffortLabel: 'Reasoning',
    reasoningLevels: {
      none: 'Off',
      low: 'Low',
      medium: 'Medium',
      high: 'High',
    },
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
    toolSummaryPosts: (count: number) => `${count} ${count === 1 ? 'post' : 'posts'}`,
    toolSummarySearchHits: (count: number, query?: string) =>
      query ? `“${query}” · ${count} ${count === 1 ? 'hit' : 'hits'}` : `${count} ${count === 1 ? 'hit' : 'hits'}`,
    toolSummaryGallery: (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`,
    toolSummaryMedia: (count: number) => `${count} ${count === 1 ? 'asset' : 'assets'}`,
    toolSummaryPostTitle: (title: string) => `“${title}”`,
    toolSummaryNotFound: 'Not found',
    toolLabels: {
      search_site: 'Search published site',
      list_all_posts: 'List all posts & drafts',
      list_published_posts: 'List published posts',
      read_post_draft: 'Read draft post',
      read_published_post: 'Read published post',
      list_published_gallery: 'List published gallery',
      list_media_assets: 'List media assets',
      get_site_config: 'Read site config',
      save_post_draft: 'Save draft post',
      patch_post_draft: 'Patch draft post',
    },
    approveSaveDraft: 'Approve & save draft',
    deny: 'Deny',
    denyReason: 'Author declined to save this draft.',
    createdDraft: 'Created private post',
    savedDraft: 'Saved',
    appliedToEditor: 'Applied changes to the active editor (not pushed or published)',
    applyToEditorBtn: 'Re-apply to editor',
    openInEditor: 'Open in editor',
    revisionHistory: 'Version history',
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
    contextLabel: 'Context:',
    protocolLabel: 'Protocol:',
    attachedImageAlt: 'Attached image',
    attachmentPreviewAlt: 'Attachment preview',
    selectedExcerptLabel: 'Selected excerpt',
    selectedExcerptPrefix: 'Regarding this selected excerpt from the current draft:',
    clearSelectedExcerpt: 'Clear selected excerpt',
    inlineQuickPolish: 'Polish',
    inlineQuickTighten: 'Tighten',
    inlineQuickFactCheck: 'Critique',
    thinking: 'Thinking…',
    thoughtProcess: 'Thought process',
    thoughtForSeconds: (seconds: number) => `Thought for ${seconds}s`,
    generatingResponse: 'Thinking…',
    scrollToBottom: 'Scroll to bottom',
    externalImageBlocked: (alt?: string) =>
      alt ? `External image blocked: ${alt}` : 'External image blocked',
    copyResponse: 'Copy response',
    copiedResponse: 'Copied',
    unconfiguredAdminToast: 'No AI model is configured yet.',
    configureModelsBtn: 'Configure',
    configureModelsAction: 'Configure providers & models',
  },
  siteSettings: {
    pageTitle: 'Site & homepage',
    preferencesPageTitle: 'Preferences',
    agentPageTitle: 'Agent settings',
    accessPageTitle: 'Access & risk control',
    systemPageTitle: 'System & credentials',
    preferencesHeading: 'Site preferences',
    preferencesDesc:
      'Configure site-wide default language, accent color, and editor defaults. These preferences contain no credentials.',
    savePreferencesBtn: 'Save preferences',
    preferencesSavedFeedback: 'Preferences saved.',
    defaultLocaleLabel: 'Default site language',
    defaultLocaleHint: 'Used when visitors have not explicitly chosen a language.',
    editorDiffGutterLabel: 'Editor diff gutter markers',
    editorDiffGutterHint: 'Show green, amber, and red change indicators beside edited blocks and source lines while editing (enabled by default).',
    diffDefaultViewLabel: 'Default article diff view',
    diffDefaultViewHint: 'Choose whether article comparisons open in rendered block view or raw source diff by default.',
    diffDefaultViewRendered: 'Rendered diff',
    diffDefaultViewSource: 'Source diff',
    diffFoldUnchangedLabel: 'Fold unchanged context by default',
    diffFoldUnchangedHint: 'Collapse unchanged blocks in article diffs by default (can always be toggled per comparison).',
    defaultAccentLabel: 'Default accent color',
    defaultAccentHint: 'Sets the default OKLCH accent hue for new visitors (visitors can still customize their own preference locally from the header).',
    defaultAccentPreviewBtn: 'Primary action',
    defaultAccentPreviewActive: 'Active section',
    importConfirmTitle: 'Overwrite site configuration?',
    importConfirmDescription:
      'Importing site.json replaces your current site info, profile, projects, and work experience.',
    importConfirmAction: 'Import & overwrite',
    savedFeedback: 'Site settings saved.',
    saveErrorFeedback: 'Could not save site settings. Please try again.',
    exportInvalidFeedback: 'Fix invalid fields before exporting site.json.',
    importErrorFeedback: 'Could not read or import site.json.',
    importedFeedback: 'Site configuration imported from JSON.',
    exportJson: 'Export site.json',
    importJson: 'Import site.json',
    importingJson: 'Importing…',
    saveSettingsBtn: 'Save site & homepage',
    savingBtn: 'Saving…',
    unsavedChangesHint: 'You have unsaved changes.',
    catalogSectionHeading: 'Site & profile',
    catalogSectionDesc:
      'Manage site metadata, profile, and social links, or import/export site.json.',
    homepageSectionHeading: 'Homepage sections',
    homepageSectionDesc:
      'Configure homepage section order, headings, columns, and content; manage projects and work experience directly in place.',
    metadataHeading: 'Site metadata',
    siteNameLabel: 'Site name',
    siteDescriptionLabel: 'Site description',
    profileHeading: 'Profile & social links',
    displayNameLabel: 'Display name',
    roleLabel: 'Role',
    emailLabel: 'Email',
    introductionLabel: 'Introduction',
    socialLinksHeading: 'Social links',
    addLinkBtn: 'Add link',
    noSocialLinks: 'No social links configured.',
    socialLabelAria: (n: number) => `Social label ${n}`,
    socialUrlAria: (n: number) => `Social URL ${n}`,
    moveSocialUp: 'Move social link up',
    moveSocialDown: 'Move social link down',
    duplicateSocialLink: 'Duplicate social link',
    removeSocialLink: 'Remove social link',
    duplicatedSocialLinkFeedback: 'Social link duplicated. Save settings to apply.',
    projectsHeading: 'Selected projects',
    projectsDesc: 'Manage project entries stored in the database; arrange visibility and order in Homepage Curation below.',
    addProjectBtn: 'Add project',
    addProjectTitle: 'Add project',
    editProjectBtn: 'Edit',
    editProjectTitle: 'Edit project',
    noProjects: 'No projects configured.',
    projectNumber: (n: number) => `Project #${n}`,
    moveProjectUp: 'Move project up',
    moveProjectDown: 'Move project down',
    duplicateProject: 'Duplicate project',
    removeProject: 'Remove project',
    duplicatedProjectFeedback: (id: string) => `Project duplicated (new ID: ${id}). Save settings to apply.`,
    fieldId: 'ID',
    fieldName: 'Name',
    fieldLink: 'Link',
    fieldPreviewVideo: 'Preview video URL (optional)',
    fieldDescription: 'Description',
    experienceHeading: 'Work experience',
    experienceDesc: 'Manage work experience entries stored in the database.',
    addExperienceBtn: 'Add experience',
    addExperienceTitle: 'Add experience',
    editExperienceBtn: 'Edit',
    editExperienceTitle: 'Edit work experience',
    doneBtn: 'Apply',
    noExperience: 'No work experience configured.',
    experienceNumber: (n: number) => `Experience #${n}`,
    moveExperienceUp: 'Move experience up',
    moveExperienceDown: 'Move experience down',
    duplicateExperience: 'Duplicate experience',
    removeExperience: 'Remove experience',
    duplicatedExperienceFeedback: (id: string) => `Experience duplicated (new ID: ${id}). Save settings to apply.`,
    fieldCompany: 'Company',
    fieldTitle: 'Title',
    fieldStart: 'Start',
    fieldEnd: 'End',
  },
  agentSettings: {
    officialProviders: 'Official providers',
    thirdPartyProviders: 'Third-party providers',
    models: 'Models',
    visitorQuotaTitle: 'Public AI & Circuit Breaker',
    visitorQuotaDesc:
      'When enabled, visitors can chat with read-only public models without signing in (no concurrency lock or cooldown). Trips automatically when daily global request or token thresholds are reached.',
    visitorQuotaEnable: 'Enable public read-only AI assistant (no login required)',
    dailyRequests: 'Global daily request fuse',
    dailyTokens: 'Global daily token fuse',
    maxSteps: 'Max tool steps / run',
    saveQuotaPolicy: 'Save circuit breaker policy',
    noPublicModelsHint: 'Enable at least one Public model under an enabled provider above before turning on public AI.',
    circuitTrippedTitle: 'Public AI circuit breaker tripped',
    circuitTrippedDesc: (reason: string, at: string) => `Reason: ${reason} (${at}). Reset today’s counter and re-enable when ready.`,
    todayGlobalUsageTitle: 'Today’s global public AI usage (UTC)',
    todayGlobalUsageSummary: (req: number, reqLimit: number, tokens: string, tokenLimit: string) =>
      `Requests ${req} / ${reqLimit} · Tokens ${tokens} / ${tokenLimit}`,
    resetUsageBtn: 'Reset today’s count',
    resetAndReenableBtn: 'Reset & re-enable',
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
    testConnection: 'Test & fetch models',
    saveProviderFull: 'Save provider',
    discoveredModelsCount: (count: number) => `${count} models`,
    filterDiscoveredModelsPlaceholder: 'Filter model IDs…',
    selectAllAvailable: (count: number) => `Select all (${count})`,
    clearSelection: 'Clear',
    alreadyAddedBadge: 'Added',
    importingModels: 'Importing…',
    importSelectedCount: (count: number) => `Import (${count})`,
    providerLabel: 'Provider',
    modelIdLabel: 'Model ID',
    displayLabel: 'Display label',
    optionalPlaceholder: 'Optional',
    publicAccessLabel: 'Public',
    defaultBadge: 'Default',
    setDefault: 'Set default',
    removeBtn: 'Remove',
    noModelsYet: 'No models configured yet.',
    runsModel: 'Model',
    runsSteps: 'Steps',
    runsTokens: 'Tokens (in / out)',
    runsStoppedBy: 'Stopped by',
    runsTime: 'Time',
    savedNamedFeedback: (name: string) => `Saved ${name}.`,
    addedModelFeedback: (modelId: string) => `Added ${modelId}.`,
    unexpectedActionError: 'Operation failed unexpectedly. Please try again.',
    writingMemoryHeading: 'Author writing guidelines / memory',
    writingMemoryDesc:
      'Capture your persistent voice, terminology preferences, and structural conventions. Injected only into the admin writing assistant static system prefix—never exposed to public visitors.',
    writingMemoryPlaceholder:
      'Example:\n- Lead with conclusions before implementation details\n- Keep technical prose concise and avoid filler adjectives\n- Preserve code identifiers in backticks',
    writingMemoryCount: (count: number, max: number) => `${count} / ${max} chars`,
    writingMemorySaveBtn: 'Save writing guidelines',
    writingMemorySavingBtn: 'Saving…',
    writingMemorySaved: 'Author writing guidelines saved.',
    writingMemoryPrivateNote:
      'Physically isolated: available only to the admin writing assistant; public routes never read this field.',
    modelsPolicyHeading: 'Model availability & public scope',
    modelsReadOnlyHint:
      'Provider credentials, base URLs, upstream model discovery, and live connection tests live under System → AI Providers.',
    noProvidersHint: 'Register AI providers and models under System before enabling them here.',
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
    unpublishBtn: 'Unpublish',
    unpublishingBtn: 'Unpublishing…',
    unpublishConfirmTitle: 'Unpublish this post?',
    unpublishConfirmBody: (title: string) =>
      `“${title}” will be removed from the public blog, homepage, and search results, while keeping its draft and revision history intact.`,
    unpublishSuccess: 'Post unpublished and kept as a draft.',
    deletePostBtn: 'Delete',
    deletingPostBtn: 'Deleting…',
    deletePostConfirmTitle: 'Permanently delete this post?',
    deletePostConfirmBody: (title: string) =>
      `“${title}” along with all of its revisions, publications, and comments will be permanently deleted. This cannot be undone.`,
    deleteSuccess: 'Post permanently deleted.',
    draftFormLabel: 'Draft',
    savingStatusLabel: 'Saving status',
    draftToolsLabel: 'Draft tools',
    currentEditorText: 'Current editor text',
    draftBaselineRevision: (rev: number) => `Draft baseline revision ${rev}`,
    notSavedToServer: 'Not saved to the server',
    loadPublishedError: 'Could not load the published version.',
    statusIdle: 'Ready to write.',
    statusCheckingPending: 'Checking the previous operation…',
    statusCheckingServer: 'Checking server draft…',
    statusUnsaved: 'Unsaved changes. Not saved to the server.',
    statusPublishing: 'Publishing…',
    statusSaving: 'Saving draft…',
    statusSaved: 'No unsaved changes.',
    statusUnconfirmed: 'The previous operation is not confirmed. Your input is preserved.',
    statusErrorPending: 'Could not confirm the previous operation. Your input is preserved.',
    statusErrorServer: 'Could not check the server draft. Your input is preserved.',
    statusInvalid: 'This operation needs your attention.',
    statusConflict: 'The server draft changed. Both copies are preserved.',
    statusMissing: 'The server draft is no longer available. Your local copy is preserved.',
    statusInterrupted: 'Navigation interrupted this operation.',
    statusDisposed: 'Writing session closed.',
    localSaved: 'Recovery copy saved on this browser.',
    localSaving: 'Saving recovery copy on this browser…',
    localFailed: 'Local recovery is unavailable. Keep this page open or explicitly save to the server.',
    localIdle: 'No local changes yet.',
    confirmedReceiptPublish: 'Previous publish confirmed.',
    confirmedReceiptSave: 'Previous save confirmed.',
    confirmedPublished: 'Post published.',
    confirmedSaved: 'Draft saved.',
    signInNewTab: 'Sign in in a new tab',
    checkServerDraft: 'Check server draft',
    retryLocalRecovery: 'Retry local recovery',
    loadingPublishedVersion: 'Loading published version…',
    refreshComparison: 'Refresh comparison',
    compareWithPublished: 'Compare with published',
    revisionHistory: 'Revision history',
    downloadSavedDraft: 'Download saved draft',
    closeComparison: 'Close comparison',
    localRecoveryTitle: 'Local recovery copies',
    localRecoveryDesc:
      'These copies belong to separate writing sessions on this browser. Recovered text remains unsubmitted until you choose Save draft or Publish.',
    untitledDraft: 'Untitled draft',
    reviewLocalText: 'Review local text',
    recoverThisCopy: 'Recover this copy',
    deleteLocalCopy: 'Delete local copy',
    continueWithoutRestoring: 'Continue without restoring',
    conflictSectionLabel: 'Draft conflict',
    conflictTitle: 'The server draft changed',
    conflictDesc:
      'Your text has not been replaced. Review the server copy or keep your local text as a separate unsaved draft.',
    reviewServerText: 'Review server text',
    useServerDraft: 'Use server draft',
    keepLocalAsNewDraft: 'Keep local text as a new draft',
    reviewServerDraftNewTab: 'Review server draft in a new tab',
    unconfirmedLabel: 'Unconfirmed operation',
    unconfirmedPublishTitle: 'Previous publish not confirmed',
    unconfirmedSaveTitle: 'Previous save not confirmed',
    unconfirmedDesc:
      'Checking reads the result without submitting again. Retrying submits the same snapshot shown below, not your newer edits.',
    reviewSubmittedText: 'Review previously submitted text',
    checkPreviousOp: 'Check previous operation',
    retryPreviousPublish: 'Retry previous publish',
    retryPreviousSave: 'Retry previous save',
    leaveWarning:
      'Your changes have not been submitted to the server. A local recovery copy will remain on this browser if it has finished saving.',
    leavePageTitle: 'Leave this page?',
    leavePageTail: 'Leaving will not retry an unconfirmed save or publish.',
    stayOnPage: 'Stay on page',
    leavePageAction: 'Leave page',
    leaveInlineTitle: 'Leave inline editor?',
    leaveInlineTail: 'Unsubmitted edits remain saved locally in History.',
    discardAndExitInline: 'Exit without saving',
    keepEditing: 'Keep editing',
    versionsDrawerBtn: 'History',
    versionsDrawerTitle: 'History',
    versionsDrawerDesc: 'Inspect unpublished drafts and saved snapshots, or load any version into the editor.',
    serverDraftSection: 'Unpublished server draft',
    serverDraftBadge: 'Server draft',
    loadServerDraftBtn: 'Load draft',
    localDraftsSection: 'Local browser drafts',
    localDraftBadge: 'Local draft',
    noLocalDrafts: 'No saved local recovery drafts for this post.',
    loadLocalDraftBtn: 'Load draft',
    serverRevisionsSection: 'Saved snapshots',
    loadingRevisions: 'Loading server revisions…',
    noServerRevisions: 'No server revisions saved yet.',
    previewRevisionBtn: 'Preview',
    applyRevisionBtn: 'Load into editor',
    openFullHistoryPage: 'Open full revision comparison',
    comparisonSectionLabel: 'Rendered version comparison',
    publishedComparisonTitle: 'Published comparison',
    publishedRevisionSummary: (revId: number, pubId: number) =>
      `Published revision ${revId} · Publication ${pubId}`,
    notPublishedYet: 'This post has not been published yet.',
    noContentDifferences: 'These versions have no content differences.',
    publishedVersionLabel: 'Published version',
    publicationLabel: (pubId: number) => `Publication ${pubId}`,
    notSavedToRevision: 'Not saved to a revision',
    revisionNumber: (revId: number) => `Revision ${revId}`,
    panelTitleSuffix: (label: string) => `${label} title`,
    panelSummarySuffix: (label: string) => `${label} summary`,
    panelBodySuffix: (label: string) => `${label} body`,
    fieldTitle: 'Title',
    fieldSummary: 'Summary',
    fieldBody: 'Body',
    untitled: 'Untitled',
    noSummary: 'No summary.',
    noBody: 'Nothing in the body.',
    editDraftTitle: 'Edit draft',
    newDraftTitle: 'New draft',
    newDraftDesc: 'Write in Markdown and save a draft.',
    backToPosts: 'Back to posts',
    restoreFormLabel: 'Restore revision',
    restoreDesc: 'Restore this snapshot into the draft without changing the published version.',
    restoring: 'Restoring…',
    restoreDraftBtn: 'Restore draft',
    matchesCurrentDraft: 'This revision matches the current draft.',
    revisionHistoryTitle: 'Revision history',
    backToEditor: 'Back to editor',
    revisionCountSummary: (count: number) =>
      `${count} ${count === 1 ? 'revision' : 'revisions'}. Restoring changes only the draft.`,
    revisionsListLabel: 'Revisions',
    revisionPagesLabel: 'Revision pages',
    revisionDetailsLabel: 'Revision details',
    lastSavedRevision: 'Last saved revision',
    currentlyPublishedRevision: 'Currently published',
    restoredFromRevision: (revId: number) => `Restored from revision ${revId}`,
    previousPage: 'Previous page',
    nextPage: 'Next page',
    pageOf: (page: number, pageCount: number) => `Page ${page} of ${pageCount}`,
    selectedRevisionLabel: 'Selected revision',
    sourceCreate: 'Created',
    sourceSave: 'Saved',
    sourcePublish: 'Published',
    sourceImport: 'Imported',
    sourceRestore: 'Restored',
    sourceMigration: 'Migrated',
    importTitle: 'Import Markdown',
    importRule1:
      'YAML front matter must include title. Description is optional and defaults to an empty string. The id field is optional.',
    importRule2:
      'Only the id field selects an existing article, never the filename. Importing completely replaces its draft without publishing.',
    importRule3:
      'Without an id, this import attempt creates a new draft. Retrying the same file reuses it. The UTF-8 Markdown body is preserved exactly.',
    importFileLabel: 'Markdown file',
    importFileHint: (maxMb: number) => `UTF-8 Markdown, up to ${maxMb} MiB.`,
    importing: 'Importing…',
    importDraftBtn: 'Import draft',
    importFallbackError:
      'Could not confirm the import. Your file selection is preserved. Check your drafts before retrying.',
    checkSavedDraftNewTab: 'Check saved draft in a new tab',
    startNewImport: 'Start new import',
    metadataHeading: 'Metadata',
    metadataDesc: 'Configure title, summary, category, tags, cover image, and custom publish time.',
    metadataToggle: 'Metadata',
    fieldCategory: 'Category',
    fieldTags: 'Tags',
    fieldCover: 'Cover image',
    fieldPublishTime: 'Publish time',
    autoPublishTime: 'Automatic',
    categoryLabel: 'Category',
    categoryPlaceholder: 'e.g. Engineering, Notes',
    tagsLabel: 'Tags',
    tagsPlaceholder: 'Add tag and press Enter…',
    removeTagLabel: (tag: string) => `Remove tag ${tag}`,
    coverImageLabel: 'Cover image',
    coverImagePlaceholder: '/media/… or https://…',
    chooseCoverFromMedia: 'Choose from media',
    uploadCoverBtn: 'Upload cover',
    clearCoverBtn: 'Clear cover',
    noReadyMedia: 'No uploaded media images available yet.',
    publishTimeLabel: 'Custom publish time',
    publishTimeReset: 'Use publish time',
    unpublishedDraftNotice: 'Editing latest draft (contains unpublished changes compared with the live post).',
    loadingInlineError: 'Could not load the inline editor.',
    diffViewMode: 'Diff',
    sourceDiffViewMode: 'Source Diff',
    renderedViewMode: 'Rendered',
    viewModeLabel: 'Comparison view',
    diffMetadataSection: 'Metadata changes',
    diffNoBodyChanges: 'Body Markdown is identical.',
    diffSummaryCounts: (added: number, removed: number, modified: number) =>
      `+${added} · -${removed} · ~${modified}`,
    diffSourceSummaryCounts: (added: number, removed: number) => `+${added} · -${removed} lines`,
    diffFoldedBlocks: (count: number) =>
      `Show ${count} unchanged ${count === 1 ? 'block' : 'blocks'}`,
    diffFoldedLines: (count: number) =>
      `Show ${count} unchanged ${count === 1 ? 'line' : 'lines'}`,
    diffCollapseFolded: 'Collapse unchanged context',
    diffBlockAdded: 'Added',
    diffBlockRemoved: 'Removed',
    diffBlockModified: 'Modified',
    diffRawFallback: 'Raw',
    diffVisualMode: 'Visual',
    diffSourceMode: 'Source',
    diffBaselineLabel: 'Baseline',
    diffTargetLabel: 'Compared',
    diffCompareAsBaselineBtn: 'Set as baseline',
    diffCurrentBaselineBadge: 'Baseline',
    diffClearBaselineBtn: 'Reset to published',
    diffBaselineRevisionSummary: (id: number) => `Comparing against revision ${id}`,
    charCountLabel: (count: number) => `${count.toLocaleString('en-US')} chars`,
    diffPrev: 'Previous diff',
    diffNext: 'Next diff',
    diffShowFullContext: 'Full article',
    diffFoldUnchangedContext: 'Compact diff',
    diffClosePreview: 'Back to editor',
    editorDockLabel: 'Editor quick actions',
    quickSaveBtn: 'Save',
    quickUploadBtn: 'Upload',
    quickInsertBtn: 'Insert',
    historyDockLabel: 'Revision quick actions',
    openRevisionsDrawer: 'History',
    revisionsDrawerDesc: 'Select any revision snapshot to compare or restore into the current draft.',
    // Unified writing model: visibility, 3-version truncate rollback, 5-slot local drafts, block+source diff
    visibilityPublic: 'Public',
    visibilityPrivate: 'Private',
    makePublicBtn: 'Make public',
    makePrivateBtn: 'Make private',
    visibilityUpdatedPublic: 'Article is now public.',
    visibilityUpdatedPrivate: 'Article is now private.',
    dateLabel: 'Date',
    dateReset: 'Clear date',
    versionIdBadge: (shortId: string) => shortId,
    currentVersionBadge: 'Current',
    versionCountSummary: (count: number) => `${count} retained ${count === 1 ? 'version' : 'versions'} (max 3)`,
    rollbackBtn: 'Roll back to this version',
    rollingBackBtn: 'Rolling back…',
    rollbackConfirmTitle: 'Truncate newer versions and roll back?',
    rollbackConfirmDesc: (shortId: string, dropCount: number) =>
      `Rolling back to ${shortId} permanently removes ${dropCount} newer ${dropCount === 1 ? 'version' : 'versions'}. This cannot be undone.`,
    rollbackSuccess: 'Rolled back to selected version.',
    localDraftsHeading: 'Local drafts',
    localDraftsCount: (count: number, max: number) => `${count} / ${max}`,
    localDraftsEmpty: 'No saved local drafts on this device.',
    saveLocalDraftBtn: 'Save local draft',
    saveAsLocalDraftBtn: 'Save as new draft',
    localDraftSaved: 'Saved to local drafts.',
    localDraftFullTitle: 'Local draft box is full (5 / 5)',
    localDraftFullDesc: 'Choose an existing draft to overwrite, or delete one first.',
    overwriteDraftBtn: 'Overwrite',
    openDraftBtn: 'Open',
    exportDraftBtn: 'Export .md',
    pushBtn: 'Push',
    pushingBtn: 'Pushing…',
    pushDialogTitle: 'Push to server',
    pushDialogDesc: 'Create a new article or replace an existing server article.',
    pushModeCreate: 'New article',
    pushModeReplace: 'Replace existing article',
    pushTargetLabel: 'Target article',
    pushTargetNoticePublic: 'This target article is currently PUBLIC — pushing updates it immediately.',
    pushTargetNoticePrivate: 'This target article is currently PRIVATE.',
    pushSuccessCreated: 'Article created.',
    pushSuccessUpdated: 'Article updated.',
    pushNoChanges: 'Already matches the server version (no new version created).',
    pushConflictNotice: 'The target article changed on the server. Review the latest content before pushing again.',
    unsavedExitTitle: 'Unsaved edits',
    unsavedExitDesc: 'Save to local drafts before leaving, or discard your unsaved changes.',
    saveAndExitBtn: 'Save draft & exit',
    discardAndExitBtn: 'Discard changes',
    diffFormatOnlyBadge: 'Format only',
    diffFormatOnlyNotice: (count: number) =>
      `${count} ${count === 1 ? 'block has' : 'blocks have'} Markdown formatting changes only (identical rendered output).`,
    diffShowBlockSource: 'View source diff',
    diffHideBlockSource: 'Hide source diff',
    diffVersionBaselineSummary: (shortId: string) => `Comparing against version ${shortId}`,
    confirmReplaceImportBtn: 'Confirm & replace existing article',
    importVisibilityLabel: 'Visibility for new article',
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
    dialogTitle: 'Search site',
    dialogInputLabel: 'Search posts and photos',
    dialogPlaceholder: 'Search articles and gallery...',
    clearSearch: 'Clear search',
    keyboardHint: 'Use ↑/↓ to select, Enter to open',
    openSearchPage: (count: number) => `Open search page (${count})`,
  },
  databaseNotice: {
    ariaLabel: 'Database configuration required',
    title: 'Database is not configured',
    adminDescription: 'This serverless deployment requires a PostgreSQL connection before signing in or managing content.',
    publicDescription:
      'This serverless deployment is missing DATABASE_URL, so posts, gallery items, and site data are unavailable until a database is connected.',
    envPrefix: 'Set',
    envSuffix: 'in your platform environment variables and trigger a redeploy to initialize tables and default sample content.',
    selfHostedPrefix: 'For self-hosted deployments with persistent local storage, unset',
    selfHostedMiddle: 'or run in',
    selfHostedSuffix: 'mode.',
  },
  editor: {
    toolbarLabel: 'Markdown formatting',
    modeVisual: 'Visual',
    modeSource: 'Source',
    copyMarkdown: 'Copy Markdown',
    copiedMarkdown: 'Markdown copied',
    disallowedImageNotice: (src: string) =>
      `Skipped unsupported image path "${src}". Upload images via the editor (/media/...) or use an https:// URL.`,
    modeLive: 'Live',
    modeSplit: 'Split',
    modePreview: 'Preview',
    insertBlock: 'Insert',
    undo: 'Undo',
    redo: 'Redo',
    heading2: 'Heading 2',
    heading3: 'Heading 3',
    bold: 'Bold',
    italic: 'Italic',
    strikethrough: 'Strikethrough',
    inlineCode: 'Inline code',
    link: 'Link',
    removeLink: 'Remove link',
    linkPlaceholder: 'https://example.com',
    bulletList: 'Bullet list',
    orderedList: 'Ordered list',
    taskList: 'Task list',
    quote: 'Quote',
    calloutNote: 'Note callout',
    codeBlock: 'Code block',
    table: 'Table',
    mathBlock: 'Math block',
    mermaidBlock: 'Mermaid diagram',
    imageBlock: 'Image',
    footnote: 'Footnote',
    divider: 'Divider',
    imageDialogTitle: 'Insert image',
    imageDialogDesc: 'Upload a local image, pick from your media library, or paste an image URL.',
    imageUploadBtn: 'Upload image',
    imageUrlLabel: 'Image URL',
    imageAltLabel: 'Alt text (optional)',
    imageAltPlaceholder: 'Describe this image…',
    insertBtn: 'Insert',
    continueWriting: 'Click to continue writing…',
    doneEditing: 'Done',
    slashMenuLabel: 'Insert Markdown block',
    slashHint: 'Type / to insert a block · drop or paste images',
    bodyPlaceholder: 'Start writing, or type / to insert a block…',
    editMathTitle: 'Edit formula (LaTeX)',
    latexPlaceholder: 'e.g. E = mc^2',
    editFootnoteTitle: 'Edit footnote',
    footnoteIdLabel: 'ID',
    footnoteBodyPlaceholder: 'Footnote content…',
    applyBtn: 'Apply',
    cancelBtn: 'Cancel',
    rowShort: 'Row',
    colShort: 'Col',
    addRow: 'Add row',
    deleteRow: 'Delete row',
    addColumn: 'Add column',
    deleteColumn: 'Delete column',
    deleteTable: 'Delete table',
    tableToolbarLabel: 'Table tools',
    uploadingImage: 'Uploading pasted image…',
    uploadImageFailed: 'Could not upload pasted or dropped image.',
    unsupportedImageType: 'Unsupported image format.',
    editInline: 'Edit inline',
    editInlineShort: 'Edit',
    exitInline: 'Exit editing',
    exitInlineShort: 'Exit',
    loadingInlineEditor: 'Loading inline editor…',
    openAdminWorkspace: 'Full admin workspace',
    moreActions: 'More actions',
    workbenchModeLabel: 'Workbench view',
    sourcePlaceholder: 'Write raw UTF-8 Markdown here…',
    insertImageBtn: 'Image',
    copyFullMarkdown: 'Copy full .md (with frontmatter)',
    copiedFullMarkdown: 'Full .md copied',
    managementPanelTitle: 'Post management',
    postIdLabel: 'Post UUID',
    copyUuid: 'Copy UUID',
    copiedUuid: 'UUID copied',
    mediaRefsLabel: 'Media assets',
    mediaRefsCount: (count: number) => `${count} referenced`,
    mermaidCacheLabel: 'Mermaid cache',
    mermaidCacheSummary: (cached: number, total: number) => `${cached}/${total} cached`,
    mermaidCacheEmpty: 'No Mermaid blocks',
    rebuildMermaidCache: 'Rebuild SVG cache',
    rebuildingMermaidCache: 'Rendering…',
    mermaidCacheRebuilt: (saved: number) => `Mermaid cache updated (${saved}).`,
    mermaidCacheRebuildError: 'Failed to rebuild Mermaid cache.',
    frontmatterLabel: 'nimora-post/v2 frontmatter',
    lifecycleSectionLabel: 'Files & lifecycle',
    exportDraftFile: 'Export draft .md',
    exportPublishedFile: 'Export published .md',
    openFullHistory: 'Full revision history',
    previewBannerHint: 'Live preview matching the published article layout',
    saveDraftBtn: 'Save draft',
    publishBtn: 'Publish',
    uploadBtn: 'Upload',
    uploadingBtn: 'Uploading…',
    uploadDialogTitle: 'Upload changes',
    uploadDialogDesc: 'Choose whether to record a draft revision on the server or publish live.',
    uploadRecordBtn: 'Record',
    uploadRecordDesc: 'Save as a server revision without updating the live post.',
    uploadPublishBtn: 'Publish',
    uploadPublishDesc: 'Save a revision and publish immediately to the blog page.',
    titleLabel: 'Title',
    descriptionLabel: 'Description',
    bodyLabel: 'Body',
    titlePlaceholder: 'Untitled post',
    descriptionPlaceholder: 'Optional short summary…',
    askAi: 'Ask AI',
    deleteBlock: 'Delete block',
    unwrapBlock: 'Turn into paragraph',
    duplicateBlock: 'Duplicate block',
    moveBlockUp: 'Move up',
    moveBlockDown: 'Move down',
    insertBlockBelow: 'Insert block below',
    blockHandleLabel: 'Drag to reorder or click for block actions',
    deleteCodeBlock: 'Delete code block',
    editCodeBlock: 'Edit code block',
    editMermaid: 'Edit Mermaid diagram',
    codeLanguage: 'Code language',
    codeMeta: 'Code fence meta',
    deleteCallout: 'Delete callout',
    editFormula: 'Edit formula',
    dismissKeyboard: 'Hide keyboard',
    mobileFormatToolbar: 'Formatting and block actions',
  },
  mediaAdmin: {
    pageTitle: 'Media & Gallery',
    pageDesc:
      'Upload images, curate public gallery entries, copy Markdown references, and clean up unreferenced media assets.',
    storageMissingPrefix: 'Object storage is not configured for this serverless deployment.',
    storageMissingLink: 'Configure S3 / R2 in Settings → System',
    storageMissingSuffix: 'before uploading images.',
    gallerySectionLabel: 'Gallery management',
    galleryHeading: 'Gallery',
    galleryDescPrefix: 'Photos published to the public',
    galleryDescSuffix: 'stream and their captions.',
    mediaSectionLabel: 'Media assets library',
    mediaHeading: 'Media assets',
    mediaDesc: 'Uploaded image pool and reference checks across posts and gallery items.',
    copyMarkdown: 'Copy Markdown',
    copiedMarkdown: 'Copied Markdown',
    deleteErrorFallback: 'Could not delete the media file. Please try again.',
    mediaRemoved: 'Media file deleted.',
    noMediaYet: 'No media uploaded yet.',
    filterAll: (count: number) => `All (${count})`,
    filterUnreferenced: (count: number) => `Unreferenced (${count})`,
    noUnreferencedMedia: 'Every uploaded media asset is currently referenced.',
    pendingUpload: 'Pending upload',
    stateReady: 'Ready',
    statePending: 'Pending',
    uploadedAt: 'Uploaded',
    referencesLabel: 'References',
    referencesFor: (name: string) => `References for ${name}`,
    statusDraft: 'Draft',
    statusPublished: 'Published',
    historyCount: (count: number) => `History (${count})`,
    galleryRefPrefix: 'Gallery:',
    notReferenced: 'Not referenced',
    unavailableUntilReady: 'Unavailable until ready',
    deleting: 'Deleting…',
    deleteDialogTitle: 'Delete this image?',
    deleteDialogDesc: (name: string) => `"${name}" will be permanently deleted from the server.`,
    uploadInsertedChangedError:
      'The image was uploaded, but the editor content changed. Choose where to insert it, then insert the uploaded image.',
    uploadFailedRetry: 'Could not upload the image. Retry this file.',
    chooseAnotherImage: 'Choose another image',
    addImage: 'Add image',
    chooseImageAria: 'Choose image',
    uploading: 'Uploading…',
    insertUploadedImage: 'Insert uploaded image',
    retryUpload: 'Retry upload',
    uploadAndInsert: 'Upload and insert',
    uploadLimitHint: (maxMb: number, maxMp: number) =>
      `JPEG, PNG, GIF, or WebP · up to ${maxMb} MiB and ${maxMp} megapixels. Uploading does not save or publish this post.`,
    galleryUploadedFeedback: (name: string) => `Uploaded "${name}".`,
    galleryUploadError: 'Could not upload the image.',
    gallerySelectFirst: 'Upload or select an image first.',
    galleryPublished: 'Gallery item published.',
    galleryDraftSaved: 'Gallery draft saved.',
    gallerySaveError: 'Could not save this gallery item. Please try again.',
    galleryMovedToDraft: 'Moved back to draft.',
    galleryStatusError: 'Could not update the publish status.',
    galleryRemoved: 'Gallery item removed.',
    galleryDeleteError: 'Could not delete this gallery item.',
    editPhoto: 'Edit photo',
    addPhoto: 'Add photo',
    editorHint: 'Upload a new image or reuse a ready asset from your media library.',
    cancelEdit: 'Cancel edit',
    noImageSelected: 'No image selected',
    uploadNewImage: 'Upload new image',
    existingMediaAsset: 'Existing media asset',
    noUploadedMediaOption: 'No uploaded media yet',
    fieldTitle: 'Title',
    titlePlaceholder: 'Morning light over the harbor',
    fieldCaption: 'Caption',
    captionPlaceholder: 'Optional note about the frame, camera, or context.',
    fieldLocation: 'Location',
    locationPlaceholder: 'Kyoto',
    fieldTakenAt: 'Date taken',
    saving: 'Saving…',
    saveDraftBtn: 'Save draft',
    publishPhotoBtn: 'Publish photo',
    allPhotosHeading: (count: number) => `All photos (${count})`,
    galleryItemsAria: 'Gallery items',
    actionEdit: 'Edit',
    actionUnpublish: 'Unpublish',
    actionPublish: 'Publish',
    actionView: 'View',
    noGalleryPhotosYet: 'No gallery photos yet.',
    deleteGalleryTitle: 'Delete gallery item?',
    deleteGalleryDesc: (title: string) =>
      `"${title}" will be removed from the gallery. The underlying file remains in the media library.`,
    storageSavedS3: 'S3 / R2 storage settings saved.',
    storageSavedLocal: 'Switched to local disk storage.',
    storageActiveBackend: 'Active backend:',
    storageLocalDisk: 'Local disk',
    storageNotConfigured: 'Not configured',
    storageUpdatedAt: (date: string) => `Updated ${date}`,
    storageEncryptionMissing: 'AUTH_SECRET is not configured, so object storage credentials cannot be saved.',
    storageBackendLabel: 'Storage backend',
    storageLocalDiskOption: 'Local disk (.data/media)',
    storageS3Option: 'S3 / Cloudflare R2',
    storageServerlessHint: 'Serverless deployment requires S3-compatible object storage.',
    storageBucketLabel: 'Bucket',
    storageBucketPlaceholder: 'Bucket name',
    storageRegionLabel: 'Region',
    storageEndpointLabel: 'Endpoint URL',
    storageAccessKeyLabel: 'Access Key ID',
    storageSecretKeyLabel: 'Secret Access Key',
    storageKeyPrefixLabel: 'Key prefix',
    storageForcePathStyle: 'Force path-style addressing',
    storageTesting: 'Testing…',
    storageTestBtn: 'Test connection',
    storageSaveBtn: 'Save',
  },
  homeAdmin: {
    hintWriting: 'Shown beside your profile introduction at the top of the homepage.',
    hintGallery: 'Shown as a 3-column showcase strip linking to /gallery and the lightbox.',
    hintProjects:
      'Featured projects shown on the homepage — add, edit, reorder, or hide entries directly here.',
    hintExperience:
      'Work experience shown on the homepage — add, edit, reorder, or hide entries directly here.',
    publishedPostSubtitle: 'Published post',
    publishedPhotoSubtitle: 'Published photo',
    savedFeedback: 'Homepage settings saved.',
    saveErrorFeedback: 'Could not save homepage settings. Please try again.',
    sectionNameWriting: 'Writing',
    sectionNameGallery: 'Gallery',
    sectionNameProjects: 'Projects',
    sectionNameExperience: 'Experience',
    showOnHomepage: 'Show on homepage',
    moveSectionUp: (key: string) => `Move ${key} section up`,
    moveSectionDown: (key: string) => `Move ${key} section down`,
    headingLabel: 'Heading',
    maxItemsLabel: 'Max items',
    maxColumnsLabel: 'Max columns',
    columnCountOption: (count: number) => `${count} columns`,
    selectionModeLabel: 'Selection mode',
    modeLatest: 'Latest published automatically',
    modeManual: 'Manual curated list only',
    curatedEntries: 'Curated entries',
    entries: 'Entries',
    latestModeNotice: (max: number) =>
      `Currently showing latest ${max} published items; switch mode to “Manual curated list only” to use the picks below.`,
    entriesListAria: (key: string) => `${key} homepage entries`,
    unpublishedBadge: 'Unpublished',
    showEntry: 'Show',
    moveEntryUp: (label: string) => `Move ${label} up`,
    moveEntryDown: (label: string) => `Move ${label} down`,
    removeEntry: (label: string) => `Remove ${label}`,
    noManualEntries: 'No manual entries added yet.',
    noSiteEntries: 'No entries found in site data.',
    chooseEntryAria: (key: string) => `Choose ${key} entry to add`,
    noMorePublished: 'No more published items to add',
    addEntryBtn: 'Add entry',
    viewHomepage: 'View homepage',
    savingBtn: 'Saving…',
    saveHomepageBtn: 'Save homepage',
  },
  guide: {
    pageTitle: 'Guide',
    pageDesc: 'Configuration reference and setup helper tools.',
    settingsBtn: 'Settings',
    section1Title: '1. First-run checklist',
    section1Item1Prefix: 'Update site title, bio, social links, projects, and work experience in',
    section1Item1Link: 'Settings → Site',
    section1Item2Prefix: 'Arrange homepage section order and visibility in',
    section1Item2Link: 'Settings → Site & homepage',
    section1Item3Prefix: 'Edit or delete the seeded sample entries in',
    section1Item3LinkPosts: 'Posts',
    section1Item3And: 'and',
    section1Item3LinkMedia: 'Media',
    section1Item3Suffix: '; deleted seed items will not return on future restarts.',
    section2Title: '2. Object storage (S3 / Cloudflare R2)',
    section2Item1Prefix: 'Configure storage under',
    section2Item1Link: 'Settings → System',
    section2Item1Mid: '. Credentials are encrypted with',
    section2Item1Suffix: 'and stored in PostgreSQL.',
    section2Item2Prefix: 'For Cloudflare R2, use',
    section2Item2Mid1: 'as Region and',
    section2Item2Mid2: 'as Endpoint URL (without the bucket name).',
    section2Item3:
      'Uploaded images are validated and converted to WebP before storage; keep uploads under 4.5 MB on serverless deployments (10 MB on self-hosted).',
    section3Title: '3. AI writing assistant',
    section3Item1Prefix: 'Configure OpenAI, Anthropic, Google, or any custom third-party provider in',
    section3Item1Link: 'Settings → System',
    section3Item2Prefix: 'OpenAI-compatible and Anthropic endpoints expect',
    section3Item2Mid: '; Google Generative AI endpoints expect',
    section3Item3:
      'Click Fetch to discover upstream models or add model IDs manually. Only enabled models appear in the header assistant drawer.',
    section3Item4Prefix: 'Draft updates proposed by the assistant via',
    section3Item4Suffix: 'always pause for a side-by-side diff approval and never publish directly.',
    section4Title: '4. Helper tools',
    helperCallbackUrl: 'GitHub OAuth callback URL',
    helperGithubId: 'Find GitHub numeric user ID',
    helperAuthSecret: 'Generate AUTH_SECRET',
  },
  authUi: {
    signInTitle: 'Sign in',
    signInDesc: 'Sign in with a configured account to join discussions or manage this site.',
    errNotAllowed: 'This GitHub account is not allowed to manage this site.',
    errServerUnavailable: 'Sign-in is unavailable. Please check the server logs.',
    errDefault: 'GitHub sign-in could not be completed. Please try signing in again.',
    copy: 'Copy',
    copied: 'Copied',
    githubUserNotFound: (clean: string) => `GitHub user "${clean}" not found.`,
    githubApiError: (status: number) => `GitHub API returned HTTP ${status}.`,
    githubNumericIdError: 'Could not read numeric user ID from GitHub response.',
    githubNetworkError: 'Failed to reach api.github.com from this browser.',
    githubUsernameLabel: 'GitHub username',
    lookupIdBtn: 'Lookup ID',
    regenerateSecret: 'Regenerate AUTH_SECRET',
    generateSecret: 'Generate AUTH_SECRET',
    oauthSetupTitle: 'Set up GitHub admin sign-in',
    oauthSetupDescPrefix: 'Complete these four steps on this page to configure GitHub OAuth and enable',
    oauthSetupDescSuffix: 'sign-in.',
    step1Title: '1. Create a GitHub OAuth App',
    step1OpenPrefix: 'Open',
    step1LinkText: 'GitHub → New OAuth App',
    step1Mid: ', enter any',
    step1AppNameStrong: 'Application name',
    step1SuchAs: '(such as',
    step1Tail: '), and paste the two URLs below:',
    homepageUrlLabel: 'Homepage URL',
    callbackUrlLabel: 'Authorization callback URL',
    step1RegisterClick: 'Click',
    step1RegisterStrong: 'Register application',
    step1RegisterCopy: ', copy the',
    step1ClientIdStrong: 'Client ID',
    step1ThenClick: ', then click',
    step1GenerateSecretStrong: 'Generate a new client secret',
    step1Finish: 'and copy the secret before leaving the page (GitHub only displays the full secret once).',
    step2Title: '2. Find your numeric ADMIN_GITHUB_ID',
    step2Desc:
      'Only this single GitHub account is allowed to manage this site. Look up your numeric user ID by username below (do not use your username or Client ID).',
    step3Title: '3. Generate AUTH_SECRET',
    step3Desc:
      'Signs admin sessions and encrypts S3/R2 and AI provider keys saved in PostgreSQL. Generate once and keep it unchanged across redeploys.',
    step4Title: '4. Save these 4 environment variables and restart',
    step4DescPrefix: 'Add the 4 variables below to your deployment environment variables or',
    step4DescSuffix: 'file, then redeploy or restart the app and refresh this page to sign in.',
    copyNameLabel: 'Copy name',
    step4FooterPrefix: 'Storage (S3 / Cloudflare R2) and AI provider keys are configured inside',
    step4FooterSuffix: 'after signing in—no extra environment variables are needed.',
    envKindPlain: 'Plain / Config',
    envKindSecret: 'Secret',
    envClientIdSource: 'Client ID from GitHub OAuth App (Step 1)',
    envClientSecretSource: 'Client secret generated in Step 1',
    envAdminIdSource: 'Numeric user ID looked up in Step 2',
    envAuthSecretSource: 'Random 32-byte key generated in Step 3',
    devLoginBadge: 'DEV ONLY',
    devLoginTitle: 'Local terminal sign-in',
    devLoginDesc:
      'A single-use 8-character code has been printed to your dev server terminal. Enter it here to mint a real Better Auth session on localhost or a LAN device.',
    devLoginCodeLabel: 'Terminal code',
    devLoginCodePlaceholder: 'XXXX-XXXX',
    devLoginAdminBtn: 'Sign in as local admin',
    devLoginMemberBtn: 'Sign in as local member',
    devLoginSubmitting: 'Signing in…',
    devLoginRefreshBtn: 'Print new code',
    devLoginRefreshed: 'A new code has been printed to your dev server terminal.',
    devLoginErrInvalid: 'Incorrect code. Check the dev server terminal and try again.',
    devLoginErrExpired: 'Code expired. Click "Print new code" to generate a fresh one.',
    devLoginErrLocked: 'Too many failed attempts. Print a new code in the terminal.',
    devLoginErrFailed: 'Could not complete local sign-in. Check the dev server logs.',
    devLoginOAuthGuideSummary: 'View GitHub OAuth setup guide',
    oauthNotConfiguredNotice: 'GitHub OAuth environment variables are not configured yet.',
    oauthNotConfiguredOpenGuide: 'Open setup guide',
    oauthNotConfiguredToast: 'GitHub OAuth is not configured yet. Showing the setup guide.',
    orDivider: 'or',
    devLoginEnterBtn: 'Sign in with local terminal code',
    devLoginBackBtn: 'Back to sign-in options',
    devLoginIssuing: 'Printing code…',
  },
  errors: {
    notFoundCode: '404',
    notFoundTitle: 'Page not found',
    notFoundDesc: 'The page you are looking for may have been moved, deleted, or the link may be incorrect.',
    runtimeTitle: 'Something went wrong',
    runtimeDesc: 'We could not complete this request. Try reloading the page or return home.',
    retryBtn: 'Try again',
    backHomeBtn: 'Back to home',
    browseBlogBtn: 'Browse writing',
  },
  commentWebhook: {
    heading: 'New Comment Webhook Notification (Optional)',
    description:
      'Leave blank to disable outbound notifications. When configured, new pending comments trigger a non-blocking JSON webhook push (compatible with Slack / Discord / custom endpoints). URLs are encrypted at rest.',
    enableLabel: 'Send webhook notification on new pending comments',
    urlLabel: 'Webhook URL (write-only)',
    storedMaskHint: (mask: string) => `Encrypted URL stored: ${mask} (leave blank to keep existing)`,
    testBtn: 'Test webhook',
    clearBtn: 'Clear',
    saveBtn: 'Save notification settings',
    configureBtn: 'Configure webhook',
    dialogTitle: 'Configure comment webhook notification',
    statusEnabled: (mask: string) => `Enabled · ${mask}`,
    statusDisabled: (mask: string) => `Paused · ${mask}`,
    statusUnconfigured: 'Not configured · No outbound requests sent',
    savedFeedback: 'Comment webhook settings saved.',
    clearedFeedback: 'Comment webhook configuration cleared.',
    clearConfirmTitle: 'Clear comment webhook configuration?',
    clearConfirmDesc:
      'This disables new-comment webhook notifications and deletes the encrypted webhook URL immediately.',
    clearConfirmAction: 'Clear configuration',
  },
  systemSecurity: {
    heading: 'Master Key & Encryption',
    description:
      'Manages how AUTH_SECRET is stored and rotated across saved credentials.',
    secretSourceLabel: 'Master key source',
    secretSourceFile: 'Local data file (.data/auth-secret)',
    secretSourceEnv: 'Environment variable (AUTH_SECRET)',
    secretSourceUnset: 'Not initialized',
    secretFileHint:
      'In self-hosted file mode, rotating generates a fresh 256-bit key in place, re-encrypts saved credentials atomically, and signs you out to re-authenticate.',
    secretEnvHint:
      'Managed by environment variables. To rotate smoothly, place the previous secret in AUTH_SECRET_PREVIOUS, update AUTH_SECRET, and redeploy/restart so setup updates stored secrets automatically.',
    rotateLocalKeyBtn: 'Rotate local master key',
    rotatingLocalKeyBtn: 'Rotating…',
    rotateConfirmTitle: 'Rotate local AUTH_SECRET?',
    rotateConfirmDesc:
      'A new master key will re-encrypt stored AI, object storage, and webhook credentials, invalidate current login sessions, and return you to sign in again.',
    rotateConfirmAction: 'Rotate & sign out',
    rotateSuccessFeedback: (reencrypted: number) =>
      reencrypted > 0
        ? `Rotated local master key and re-encrypted ${reencrypted} stored credentials. Please sign in again.`
        : 'Rotated local master key. Please sign in again.',
    aiProvidersHeading: 'AI providers & model registration',
    aiProvidersDesc:
      'Configure API keys, compatible endpoints, upstream /models discovery, and live single-model connection tests.',
    fetchModelsDialogTitle: (name: string) => `Fetch models · ${name}`,
    manualAddModelBtn: 'Add model manually',
    manualAddModelTitle: 'Register model ID manually',
    editProviderBtn: 'Configure',
    testModelBtn: 'Test',
    testingModelBtn: 'Testing…',
    infraHeading: 'Object storage & notifications',
    infraDesc:
      'Manage media/gallery storage backend credentials (S3 / Cloudflare R2) and encrypted new-comment webhooks.',
    storageSectionHeading: 'Media storage',
    storageSectionDesc:
      'Manage the storage backend for post and gallery images (local disk or S3 / Cloudflare R2); credentials are encrypted at rest.',
    storageCardTitle: 'Media & gallery storage',
    configureStorageBtn: 'Configure storage',
    storageDialogTitle: 'Configure object storage',
    runtimeStatusHeading: 'Runtime & storage status',
    localDiskLabel: 'Local disk',
    localDiskPersistent: 'Persistent',
    localDiskEphemeral: 'Ephemeral',
    databaseLabel: 'Database',
    databaseConnected: 'Connected',
    databaseMissing: 'Missing',
    mediaStorageLabel: 'Media storage',
    mediaStorageReady: 'Ready',
    mediaStorageUnconfigured: 'Not configured',
    adminOAuthLabel: 'Admin OAuth',
    adminOAuthConfigured: 'Configured',
    adminOAuthDisabled: 'Disabled',
  },
  accessControl: {
    usersHeading: 'Signed-in accounts',
    usersDesc: 'Restrict site-wide commenting and public AI access for signed-in GitHub accounts.',
    noUsers: 'No signed-in accounts yet.',
    adminBadge: 'Admin',
    blockedBadge: 'Blocked',
    blockUserBtn: 'Block',
    unblockUserBtn: 'Unblock',
    blockUserTitle: (name: string) => `Restrict ${name}?`,
    blockUserDesc: 'Restricted accounts cannot post comments or use the public AI assistant.',
    blockedUserFeedback: (name: string) => `Blocked ${name}.`,
    unblockedUserFeedback: (name: string) => `Unblocked ${name}.`,
    userNotFound: 'User not found.',
    adminCannotBeBlocked: 'The site admin account cannot be blocked.',
  },
}

export type Messages = {
  common: { [K in keyof typeof enMessages.common]: string }
  nav: { [K in keyof typeof enMessages.nav]: string }
  admin: {
    [K in keyof typeof enMessages.admin]: (typeof enMessages.admin)[K] extends string
      ? string
      : (typeof enMessages.admin)[K]
  }
  blog: {
    title: string
    allPosts: string
    editThisPost: string
    tableOfContents: string
    contentsShort: string
    openTocDrawer: string
    pageDockLabel: string
    shareShort: string
    shareCopiedShort: string
    commentsCountLabel: (count: number) => string
    discussionSummary: (count: number) => string
    openCommentsDrawer: string
    noPublishedPosts: string
    connectionsTitle: string
    connectionMutual: string
    connectionOutgoing: string
    connectionIncoming: string
    postNavigationLabel: string
    newerPost: string
    olderPost: string
    noNewerPost: string
    noOlderPost: string
  }
  gallery: {
    title: string
    allPhotos: string
    manageGallery: string
    noPublishedWorks: string
    backToGallery: string
    openDetailPage: string
    previousPhoto: string
    nextPhoto: string
    closeLightbox: string
    previewItem: (title: string) => string
    takenAtLabel: (date: string) => string
    publishedAtLabel: (date: string) => string
  }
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
    guestPublicModelsAvailable: (models: string[]) => string
    guestPublicModelsReady: string
    guestNoPublicModels: string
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
    diffUpdateExisting: string
    diffCreateNew: string
    diffPostId: string
    diffExpectedRevision: string
    diffLineStats: (added: number, removed: number) => string
    diffWas: (value: string) => string
    diffUntitled: string
    diffEmptySummary: string
    diffEmpty: string
    diffPreviewLabel: string
    diffTruncated: string
    diffNewDraftPreviewSummary: (chars: number) => string
    diffBodyUnchanged: string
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
    unconfiguredModel: string
    reasoningEffortLabel: string
    reasoningLevels: {
      none: string
      low: string
      medium: string
      high: string
    }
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
    toolSummaryPosts: (count: number) => string
    toolSummarySearchHits: (count: number, query?: string) => string
    toolSummaryGallery: (count: number) => string
    toolSummaryMedia: (count: number) => string
    toolSummaryPostTitle: (title: string) => string
    toolSummaryNotFound: string
    toolLabels: {
      search_site: string
      list_all_posts: string
      list_published_posts: string
      read_post_draft: string
      read_published_post: string
      list_published_gallery: string
      list_media_assets: string
      get_site_config: string
      save_post_draft: string
      patch_post_draft: string
    }
    approveSaveDraft: string
    deny: string
    denyReason: string
    createdDraft: string
    savedDraft: string
    appliedToEditor: string
    applyToEditorBtn: string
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
    contextLabel: string
    protocolLabel: string
    attachedImageAlt: string
    attachmentPreviewAlt: string
    selectedExcerptLabel: string
    selectedExcerptPrefix: string
    clearSelectedExcerpt: string
    inlineQuickPolish: string
    inlineQuickTighten: string
    inlineQuickFactCheck: string
    thinking: string
    thoughtProcess: string
    thoughtForSeconds: (seconds: number) => string
    generatingResponse: string
    scrollToBottom: string
    externalImageBlocked: (alt?: string) => string
    copyResponse: string
    copiedResponse: string
    unconfiguredAdminToast: string
    configureModelsBtn: string
    configureModelsAction: string
  }
  siteSettings: {
    pageTitle: string
    preferencesPageTitle: string
    agentPageTitle: string
    accessPageTitle: string
    systemPageTitle: string
    preferencesHeading: string
    preferencesDesc: string
    savePreferencesBtn: string
    preferencesSavedFeedback: string
    defaultLocaleLabel: string
    defaultLocaleHint: string
    editorDiffGutterLabel: string
    editorDiffGutterHint: string
    diffDefaultViewLabel: string
    diffDefaultViewHint: string
    diffDefaultViewRendered: string
    diffDefaultViewSource: string
    diffFoldUnchangedLabel: string
    diffFoldUnchangedHint: string
    defaultAccentLabel: string
    defaultAccentHint: string
    defaultAccentPreviewBtn: string
    defaultAccentPreviewActive: string
    importConfirmTitle: string
    importConfirmDescription: string
    importConfirmAction: string
    savedFeedback: string
    saveErrorFeedback: string
    exportInvalidFeedback: string
    importErrorFeedback: string
    importedFeedback: string
    exportJson: string
    importJson: string
    importingJson: string
    saveSettingsBtn: string
    savingBtn: string
    unsavedChangesHint: string
    catalogSectionHeading: string
    catalogSectionDesc: string
    homepageSectionHeading: string
    homepageSectionDesc: string
    metadataHeading: string
    siteNameLabel: string
    siteDescriptionLabel: string
    profileHeading: string
    displayNameLabel: string
    roleLabel: string
    emailLabel: string
    introductionLabel: string
    socialLinksHeading: string
    addLinkBtn: string
    noSocialLinks: string
    socialLabelAria: (n: number) => string
    socialUrlAria: (n: number) => string
    moveSocialUp: string
    moveSocialDown: string
    duplicateSocialLink: string
    removeSocialLink: string
    duplicatedSocialLinkFeedback: string
    projectsHeading: string
    projectsDesc: string
    addProjectBtn: string
    addProjectTitle: string
    editProjectBtn: string
    editProjectTitle: string
    noProjects: string
    projectNumber: (n: number) => string
    moveProjectUp: string
    moveProjectDown: string
    duplicateProject: string
    removeProject: string
    duplicatedProjectFeedback: (id: string) => string
    fieldId: string
    fieldName: string
    fieldLink: string
    fieldPreviewVideo: string
    fieldDescription: string
    experienceHeading: string
    experienceDesc: string
    addExperienceBtn: string
    addExperienceTitle: string
    editExperienceBtn: string
    editExperienceTitle: string
    doneBtn: string
    noExperience: string
    experienceNumber: (n: number) => string
    moveExperienceUp: string
    moveExperienceDown: string
    duplicateExperience: string
    removeExperience: string
    duplicatedExperienceFeedback: (id: string) => string
    fieldCompany: string
    fieldTitle: string
    fieldStart: string
    fieldEnd: string
  }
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
    saveQuotaPolicy: string
    noPublicModelsHint: string
    circuitTrippedTitle: string
    circuitTrippedDesc: (reason: string, at: string) => string
    todayGlobalUsageTitle: string
    todayGlobalUsageSummary: (req: number, reqLimit: number, tokens: string, tokenLimit: string) => string
    resetUsageBtn: string
    resetAndReenableBtn: string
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
    testConnection: string
    saveProviderFull: string
    discoveredModelsCount: (count: number) => string
    filterDiscoveredModelsPlaceholder: string
    selectAllAvailable: (count: number) => string
    clearSelection: string
    alreadyAddedBadge: string
    importingModels: string
    importSelectedCount: (count: number) => string
    providerLabel: string
    modelIdLabel: string
    displayLabel: string
    optionalPlaceholder: string
    publicAccessLabel: string
    defaultBadge: string
    setDefault: string
    removeBtn: string
    noModelsYet: string
    runsModel: string
    runsSteps: string
    runsTokens: string
    runsStoppedBy: string
    runsTime: string
    savedNamedFeedback: (name: string) => string
    addedModelFeedback: (modelId: string) => string
    unexpectedActionError: string
    writingMemoryHeading: string
    writingMemoryDesc: string
    writingMemoryPlaceholder: string
    writingMemoryCount: (count: number, max: number) => string
    writingMemorySaveBtn: string
    writingMemorySavingBtn: string
    writingMemorySaved: string
    writingMemoryPrivateNote: string
    modelsPolicyHeading: string
    modelsReadOnlyHint: string
    noProvidersHint: string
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
    unpublishBtn: string
    unpublishingBtn: string
    unpublishConfirmTitle: string
    unpublishConfirmBody: (title: string) => string
    unpublishSuccess: string
    deletePostBtn: string
    deletingPostBtn: string
    deletePostConfirmTitle: string
    deletePostConfirmBody: (title: string) => string
    deleteSuccess: string
    draftFormLabel: string
    savingStatusLabel: string
    draftToolsLabel: string
    currentEditorText: string
    draftBaselineRevision: (rev: number) => string
    notSavedToServer: string
    loadPublishedError: string
    statusIdle: string
    statusCheckingPending: string
    statusCheckingServer: string
    statusUnsaved: string
    statusPublishing: string
    statusSaving: string
    statusSaved: string
    statusUnconfirmed: string
    statusErrorPending: string
    statusErrorServer: string
    statusInvalid: string
    statusConflict: string
    statusMissing: string
    statusInterrupted: string
    statusDisposed: string
    localSaved: string
    localSaving: string
    localFailed: string
    localIdle: string
    confirmedReceiptPublish: string
    confirmedReceiptSave: string
    confirmedPublished: string
    confirmedSaved: string
    signInNewTab: string
    checkServerDraft: string
    retryLocalRecovery: string
    loadingPublishedVersion: string
    refreshComparison: string
    compareWithPublished: string
    revisionHistory: string
    downloadSavedDraft: string
    closeComparison: string
    localRecoveryTitle: string
    localRecoveryDesc: string
    untitledDraft: string
    reviewLocalText: string
    recoverThisCopy: string
    deleteLocalCopy: string
    continueWithoutRestoring: string
    conflictSectionLabel: string
    conflictTitle: string
    conflictDesc: string
    reviewServerText: string
    useServerDraft: string
    keepLocalAsNewDraft: string
    reviewServerDraftNewTab: string
    unconfirmedLabel: string
    unconfirmedPublishTitle: string
    unconfirmedSaveTitle: string
    unconfirmedDesc: string
    reviewSubmittedText: string
    checkPreviousOp: string
    retryPreviousPublish: string
    retryPreviousSave: string
    leaveWarning: string
    leavePageTitle: string
    leavePageTail: string
    stayOnPage: string
    leavePageAction: string
    leaveInlineTitle: string
    leaveInlineTail: string
    discardAndExitInline: string
    keepEditing: string
    versionsDrawerBtn: string
    versionsDrawerTitle: string
    versionsDrawerDesc: string
    serverDraftSection: string
    serverDraftBadge: string
    loadServerDraftBtn: string
    localDraftsSection: string
    localDraftBadge: string
    noLocalDrafts: string
    loadLocalDraftBtn: string
    serverRevisionsSection: string
    loadingRevisions: string
    noServerRevisions: string
    previewRevisionBtn: string
    applyRevisionBtn: string
    openFullHistoryPage: string
    comparisonSectionLabel: string
    publishedComparisonTitle: string
    publishedRevisionSummary: (revId: number, pubId: number) => string
    notPublishedYet: string
    noContentDifferences: string
    publishedVersionLabel: string
    publicationLabel: (pubId: number) => string
    notSavedToRevision: string
    revisionNumber: (revId: number) => string
    panelTitleSuffix: (label: string) => string
    panelSummarySuffix: (label: string) => string
    panelBodySuffix: (label: string) => string
    fieldTitle: string
    fieldSummary: string
    fieldBody: string
    untitled: string
    noSummary: string
    noBody: string
    editDraftTitle: string
    newDraftTitle: string
    newDraftDesc: string
    backToPosts: string
    restoreFormLabel: string
    restoreDesc: string
    restoring: string
    restoreDraftBtn: string
    matchesCurrentDraft: string
    revisionHistoryTitle: string
    backToEditor: string
    revisionCountSummary: (count: number) => string
    revisionsListLabel: string
    revisionPagesLabel: string
    revisionDetailsLabel: string
    lastSavedRevision: string
    currentlyPublishedRevision: string
    restoredFromRevision: (revId: number) => string
    previousPage: string
    nextPage: string
    pageOf: (page: number, pageCount: number) => string
    selectedRevisionLabel: string
    sourceCreate: string
    sourceSave: string
    sourcePublish: string
    sourceImport: string
    sourceRestore: string
    sourceMigration: string
    importTitle: string
    importRule1: string
    importRule2: string
    importRule3: string
    importFileLabel: string
    importFileHint: (maxMb: number) => string
    importing: string
    importDraftBtn: string
    importFallbackError: string
    checkSavedDraftNewTab: string
    startNewImport: string
    metadataHeading: string
    metadataDesc: string
    metadataToggle: string
    fieldCategory: string
    fieldTags: string
    fieldCover: string
    fieldPublishTime: string
    autoPublishTime: string
    categoryLabel: string
    categoryPlaceholder: string
    tagsLabel: string
    tagsPlaceholder: string
    removeTagLabel: (tag: string) => string
    coverImageLabel: string
    coverImagePlaceholder: string
    chooseCoverFromMedia: string
    uploadCoverBtn: string
    clearCoverBtn: string
    noReadyMedia: string
    publishTimeLabel: string
    publishTimeReset: string
    unpublishedDraftNotice: string
    loadingInlineError: string
    diffViewMode: string
    sourceDiffViewMode: string
    renderedViewMode: string
    viewModeLabel: string
    diffMetadataSection: string
    diffNoBodyChanges: string
    diffSummaryCounts: (added: number, removed: number, modified: number) => string
    diffSourceSummaryCounts: (added: number, removed: number) => string
    diffFoldedBlocks: (count: number) => string
    diffFoldedLines: (count: number) => string
    diffCollapseFolded: string
    diffBlockAdded: string
    diffBlockRemoved: string
    diffBlockModified: string
    diffRawFallback: string
    diffVisualMode: string
    diffSourceMode: string
    diffBaselineLabel: string
    diffTargetLabel: string
    diffCompareAsBaselineBtn: string
    diffCurrentBaselineBadge: string
    diffClearBaselineBtn: string
    diffBaselineRevisionSummary: (id: number) => string
    charCountLabel: (count: number) => string
    diffPrev: string
    diffNext: string
    diffShowFullContext: string
    diffFoldUnchangedContext: string
    diffClosePreview: string
    editorDockLabel: string
    quickSaveBtn: string
    quickUploadBtn: string
    quickInsertBtn: string
    historyDockLabel: string
    openRevisionsDrawer: string
    revisionsDrawerDesc: string
    visibilityPublic: string
    visibilityPrivate: string
    makePublicBtn: string
    makePrivateBtn: string
    visibilityUpdatedPublic: string
    visibilityUpdatedPrivate: string
    dateLabel: string
    dateReset: string
    versionIdBadge: (shortId: string) => string
    currentVersionBadge: string
    versionCountSummary: (count: number) => string
    rollbackBtn: string
    rollingBackBtn: string
    rollbackConfirmTitle: string
    rollbackConfirmDesc: (shortId: string, dropCount: number) => string
    rollbackSuccess: string
    localDraftsHeading: string
    localDraftsCount: (count: number, max: number) => string
    localDraftsEmpty: string
    saveLocalDraftBtn: string
    saveAsLocalDraftBtn: string
    localDraftSaved: string
    localDraftFullTitle: string
    localDraftFullDesc: string
    overwriteDraftBtn: string
    openDraftBtn: string
    exportDraftBtn: string
    pushBtn: string
    pushingBtn: string
    pushDialogTitle: string
    pushDialogDesc: string
    pushModeCreate: string
    pushModeReplace: string
    pushTargetLabel: string
    pushTargetNoticePublic: string
    pushTargetNoticePrivate: string
    pushSuccessCreated: string
    pushSuccessUpdated: string
    pushNoChanges: string
    pushConflictNotice: string
    unsavedExitTitle: string
    unsavedExitDesc: string
    saveAndExitBtn: string
    discardAndExitBtn: string
    diffFormatOnlyBadge: string
    diffFormatOnlyNotice: (count: number) => string
    diffShowBlockSource: string
    diffHideBlockSource: string
    diffVersionBaselineSummary: (shortId: string) => string
    confirmReplaceImportBtn: string
    importVisibilityLabel: string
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
    dialogTitle: string
    dialogInputLabel: string
    dialogPlaceholder: string
    clearSearch: string
    keyboardHint: string
    openSearchPage: (count: number) => string
  }
  databaseNotice: { [K in keyof typeof enMessages.databaseNotice]: string }
  editor: {
    [K in keyof typeof enMessages.editor]: (typeof enMessages.editor)[K] extends string
      ? string
      : (typeof enMessages.editor)[K]
  }
  mediaAdmin: {
    pageTitle: string
    pageDesc: string
    storageMissingPrefix: string
    storageMissingLink: string
    storageMissingSuffix: string
    gallerySectionLabel: string
    galleryHeading: string
    galleryDescPrefix: string
    galleryDescSuffix: string
    mediaSectionLabel: string
    mediaHeading: string
    mediaDesc: string
    copyMarkdown: string
    copiedMarkdown: string
    deleteErrorFallback: string
    mediaRemoved: string
    noMediaYet: string
    filterAll: (count: number) => string
    filterUnreferenced: (count: number) => string
    noUnreferencedMedia: string
    pendingUpload: string
    stateReady: string
    statePending: string
    uploadedAt: string
    referencesLabel: string
    referencesFor: (name: string) => string
    statusDraft: string
    statusPublished: string
    historyCount: (count: number) => string
    galleryRefPrefix: string
    notReferenced: string
    unavailableUntilReady: string
    deleting: string
    deleteDialogTitle: string
    deleteDialogDesc: (name: string) => string
    uploadInsertedChangedError: string
    uploadFailedRetry: string
    chooseAnotherImage: string
    addImage: string
    chooseImageAria: string
    uploading: string
    insertUploadedImage: string
    retryUpload: string
    uploadAndInsert: string
    uploadLimitHint: (maxMb: number, maxMp: number) => string
    galleryUploadedFeedback: (name: string) => string
    galleryUploadError: string
    gallerySelectFirst: string
    galleryPublished: string
    galleryDraftSaved: string
    gallerySaveError: string
    galleryMovedToDraft: string
    galleryStatusError: string
    galleryRemoved: string
    galleryDeleteError: string
    editPhoto: string
    addPhoto: string
    editorHint: string
    cancelEdit: string
    noImageSelected: string
    uploadNewImage: string
    existingMediaAsset: string
    noUploadedMediaOption: string
    fieldTitle: string
    titlePlaceholder: string
    fieldCaption: string
    captionPlaceholder: string
    fieldLocation: string
    locationPlaceholder: string
    fieldTakenAt: string
    saving: string
    saveDraftBtn: string
    publishPhotoBtn: string
    allPhotosHeading: (count: number) => string
    galleryItemsAria: string
    actionEdit: string
    actionUnpublish: string
    actionPublish: string
    actionView: string
    noGalleryPhotosYet: string
    deleteGalleryTitle: string
    deleteGalleryDesc: (title: string) => string
    storageSavedS3: string
    storageSavedLocal: string
    storageActiveBackend: string
    storageLocalDisk: string
    storageNotConfigured: string
    storageUpdatedAt: (date: string) => string
    storageEncryptionMissing: string
    storageBackendLabel: string
    storageLocalDiskOption: string
    storageS3Option: string
    storageServerlessHint: string
    storageBucketLabel: string
    storageBucketPlaceholder: string
    storageRegionLabel: string
    storageEndpointLabel: string
    storageAccessKeyLabel: string
    storageSecretKeyLabel: string
    storageKeyPrefixLabel: string
    storageForcePathStyle: string
    storageTesting: string
    storageTestBtn: string
    storageSaveBtn: string
  }
  homeAdmin: {
    hintWriting: string
    hintGallery: string
    hintProjects: string
    hintExperience: string
    publishedPostSubtitle: string
    publishedPhotoSubtitle: string
    savedFeedback: string
    saveErrorFeedback: string
    sectionNameWriting: string
    sectionNameGallery: string
    sectionNameProjects: string
    sectionNameExperience: string
    showOnHomepage: string
    moveSectionUp: (key: string) => string
    moveSectionDown: (key: string) => string
    headingLabel: string
    maxItemsLabel: string
    maxColumnsLabel: string
    columnCountOption: (count: number) => string
    selectionModeLabel: string
    modeLatest: string
    modeManual: string
    curatedEntries: string
    entries: string
    latestModeNotice: (max: number) => string
    entriesListAria: (key: string) => string
    unpublishedBadge: string
    showEntry: string
    moveEntryUp: (label: string) => string
    moveEntryDown: (label: string) => string
    removeEntry: (label: string) => string
    noManualEntries: string
    noSiteEntries: string
    chooseEntryAria: (key: string) => string
    noMorePublished: string
    addEntryBtn: string
    viewHomepage: string
    savingBtn: string
    saveHomepageBtn: string
  }
  guide: { [K in keyof typeof enMessages.guide]: string }
  authUi: {
    signInTitle: string
    signInDesc: string
    errNotAllowed: string
    errServerUnavailable: string
    errDefault: string
    copy: string
    copied: string
    githubUserNotFound: (clean: string) => string
    githubApiError: (status: number) => string
    githubNumericIdError: string
    githubNetworkError: string
    githubUsernameLabel: string
    lookupIdBtn: string
    regenerateSecret: string
    generateSecret: string
    oauthSetupTitle: string
    oauthSetupDescPrefix: string
    oauthSetupDescSuffix: string
    step1Title: string
    step1OpenPrefix: string
    step1LinkText: string
    step1Mid: string
    step1AppNameStrong: string
    step1SuchAs: string
    step1Tail: string
    homepageUrlLabel: string
    callbackUrlLabel: string
    step1RegisterClick: string
    step1RegisterStrong: string
    step1RegisterCopy: string
    step1ClientIdStrong: string
    step1ThenClick: string
    step1GenerateSecretStrong: string
    step1Finish: string
    step2Title: string
    step2Desc: string
    step3Title: string
    step3Desc: string
    step4Title: string
    step4DescPrefix: string
    step4DescSuffix: string
    copyNameLabel: string
    step4FooterPrefix: string
    step4FooterSuffix: string
    envKindPlain: string
    envKindSecret: string
    envClientIdSource: string
    envClientSecretSource: string
    envAdminIdSource: string
    envAuthSecretSource: string
    devLoginBadge: string
    devLoginTitle: string
    devLoginDesc: string
    devLoginCodeLabel: string
    devLoginCodePlaceholder: string
    devLoginAdminBtn: string
    devLoginMemberBtn: string
    devLoginSubmitting: string
    devLoginRefreshBtn: string
    devLoginRefreshed: string
    devLoginErrInvalid: string
    devLoginErrExpired: string
    devLoginErrLocked: string
    devLoginErrFailed: string
    devLoginOAuthGuideSummary: string
    oauthNotConfiguredNotice: string
    oauthNotConfiguredOpenGuide: string
    oauthNotConfiguredToast: string
    orDivider: string
    devLoginEnterBtn: string
    devLoginBackBtn: string
    devLoginIssuing: string
  }
  errors: {
    notFoundCode: string
    notFoundTitle: string
    notFoundDesc: string
    runtimeTitle: string
    runtimeDesc: string
    retryBtn: string
    backHomeBtn: string
    browseBlogBtn: string
  }
  commentWebhook: {
    heading: string
    description: string
    enableLabel: string
    urlLabel: string
    storedMaskHint: (mask: string) => string
    testBtn: string
    clearBtn: string
    saveBtn: string
    configureBtn: string
    dialogTitle: string
    statusEnabled: (mask: string) => string
    statusDisabled: (mask: string) => string
    statusUnconfigured: string
    savedFeedback: string
    clearedFeedback: string
    clearConfirmTitle: string
    clearConfirmDesc: string
    clearConfirmAction: string
  }
  systemSecurity: {
    heading: string
    description: string
    secretSourceLabel: string
    secretSourceFile: string
    secretSourceEnv: string
    secretSourceUnset: string
    secretFileHint: string
    secretEnvHint: string
    rotateLocalKeyBtn: string
    rotatingLocalKeyBtn: string
    rotateConfirmTitle: string
    rotateConfirmDesc: string
    rotateConfirmAction: string
    rotateSuccessFeedback: (reencrypted: number) => string
    aiProvidersHeading: string
    aiProvidersDesc: string
    fetchModelsDialogTitle: (name: string) => string
    manualAddModelBtn: string
    manualAddModelTitle: string
    editProviderBtn: string
    testModelBtn: string
    testingModelBtn: string
    infraHeading: string
    infraDesc: string
    storageSectionHeading: string
    storageSectionDesc: string
    storageCardTitle: string
    configureStorageBtn: string
    storageDialogTitle: string
    runtimeStatusHeading: string
    localDiskLabel: string
    localDiskPersistent: string
    localDiskEphemeral: string
    databaseLabel: string
    databaseConnected: string
    databaseMissing: string
    mediaStorageLabel: string
    mediaStorageReady: string
    mediaStorageUnconfigured: string
    adminOAuthLabel: string
    adminOAuthConfigured: string
    adminOAuthDisabled: string
  }
  accessControl: {
    usersHeading: string
    usersDesc: string
    noUsers: string
    adminBadge: string
    blockedBadge: string
    blockUserBtn: string
    unblockUserBtn: string
    blockUserTitle: (name: string) => string
    blockUserDesc: string
    blockedUserFeedback: (name: string) => string
    unblockedUserFeedback: (name: string) => string
    userNotFound: string
    adminCannotBeBlocked: string
  }
}
