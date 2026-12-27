// Each task asks for only the read scopes and optional writes it needs.
export const assistantTasks = [
  {
    label: "Summarise my feeds",
    value: "feeds-read",
    prompt:
      "Summarise today’s unread stories in my local time zone. Group related stories, link to the originals and leave everything unread.",
    access: "Read feed entries and their stored text.",
  },
  {
    label: "Summarise and mark stories read",
    value: "feeds-read feed-status",
    prompt:
      "Summarise today’s unread news with links. Ask me before marking just the stories in the summary as read.",
    access:
      "Read feeds and change which stories are read. Read entries can expire after 30 days.",
  },
  {
    label: "Save stories to Read later",
    value: "feeds-read feed-save",
    prompt:
      "Find stories about renewable energy in my feeds. Show me five with links and save only the ones I choose to Read later.",
    access:
      "Read feeds and save stories to Read later without reading the rest of your library.",
  },
  {
    label: "Review my library",
    value: "read",
    prompt:
      "Show me my most common tags and sites. Find likely duplicates among my imports and explain why they match.",
  },
  {
    label: "Organise bookmarks with tags",
    value: "read organize",
    prompt:
      "Suggest tags for my recent bookmarks. Show the proposed changes and wait for my approval before adding any tags.",
    access: "Add and remove tags on selected bookmarks.",
  },
  {
    label: "Organise bookmarks into collections",
    value: "read collections",
    prompt:
      "Review my collections and suggest where to file my unfiled bookmarks. Show me the proposed changes and wait for approval before making them.",
    access:
      "Create, edit and reorder collections, remove empty ones and move bookmarks.",
  },
  {
    label: "Save new links",
    value: "read save",
    prompt: "Save the next link I send to Read later with the tag research.",
    access: "Save new links to Read later.",
  },
  {
    label: "Clean up broken links",
    value: "read cleanup",
    prompt:
      "Show imported bookmarks with recorded 404 or 410 errors. Include the last check date. Wait for me to choose which ones to move to Trash.",
    access:
      "Move eligible broken links to Trash and restore any recoverable bookmark. Trash expires after 24 hours.",
  },
  {
    label: "Review private project links",
    value: "read private-cleanup",
    prompt:
      "Group possible private project links by host. Explain each match. Only move links to Trash after I confirm them individually.",
    access:
      "Move suspected private links to Trash one at a time. Public links can match. Trash expires after 24 hours.",
  },
  {
    label: "Compare feeds with my library",
    value: "read feeds-read",
    prompt:
      "Compare today’s feed stories with my saved bookmarks. Link each story to any relevant bookmarks I’ve already saved.",
    access: "Read feed entries and their stored text.",
  },
];
