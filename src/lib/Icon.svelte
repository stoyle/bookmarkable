<script module lang="ts">
import Activity from "@lucide/svelte/icons/activity";
import ArrowDown from "@lucide/svelte/icons/arrow-down";
import GripVertical from "@lucide/svelte/icons/grip-vertical";
import ArrowLeft from "@lucide/svelte/icons/arrow-left";
import ArrowRight from "@lucide/svelte/icons/arrow-right";
import ArrowRightLeft from "@lucide/svelte/icons/arrow-right-left";
import ArrowUp from "@lucide/svelte/icons/arrow-up";
import Bookmark from "@lucide/svelte/icons/bookmark";
import BookmarkPlus from "@lucide/svelte/icons/bookmark-plus";
import BookOpen from "@lucide/svelte/icons/book-open";
import Bot from "@lucide/svelte/icons/bot";
import Check from "@lucide/svelte/icons/check";
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import Clock from "@lucide/svelte/icons/clock";
import Download from "@lucide/svelte/icons/download";
import Ellipsis from "@lucide/svelte/icons/ellipsis";
import ExternalLink from "@lucide/svelte/icons/external-link";
import EyeOff from "@lucide/svelte/icons/eye-off";
import FileSearch from "@lucide/svelte/icons/file-search";
import Folder from "@lucide/svelte/icons/folder";
import Info from "@lucide/svelte/icons/info";
import Keyboard from "@lucide/svelte/icons/keyboard";
import Link from "@lucide/svelte/icons/link";
import ListFilter from "@lucide/svelte/icons/list-filter";
import ListPlus from "@lucide/svelte/icons/list-plus";
import Mail from "@lucide/svelte/icons/mail";
import MailPlus from "@lucide/svelte/icons/mail-plus";
import Menu from "@lucide/svelte/icons/menu";
import MessageSquareText from "@lucide/svelte/icons/message-square-text";
import Palette from "@lucide/svelte/icons/palette";
import PanelLeft from "@lucide/svelte/icons/panel-left";
import Pin from "@lucide/svelte/icons/pin";
import List from "@lucide/svelte/icons/list";
import Grid from "@lucide/svelte/icons/layout-grid";
import Pencil from "@lucide/svelte/icons/pencil";
import Plus from "@lucide/svelte/icons/plus";
import Puzzle from "@lucide/svelte/icons/puzzle";
import Quote from "@lucide/svelte/icons/quote";
import RefreshCw from "@lucide/svelte/icons/refresh-cw";
import Rss from "@lucide/svelte/icons/rss";
import Search from "@lucide/svelte/icons/search";
import Settings2 from "@lucide/svelte/icons/settings-2";
import Smartphone from "@lucide/svelte/icons/smartphone";
import SquareCheck from "@lucide/svelte/icons/square-check";
import Star from "@lucide/svelte/icons/star";
import StickyNote from "@lucide/svelte/icons/sticky-note";
import Tag from "@lucide/svelte/icons/tag";
import Trash from "@lucide/svelte/icons/trash";
import Upload from "@lucide/svelte/icons/upload";
import User from "@lucide/svelte/icons/user";
import X from "@lucide/svelte/icons/x";

const icons = {
  extension: Puzzle,
  edit: Pencil,
  list: List,
  grid: Grid,
  pin: Pin,
  "pin-filled": Pin,
  "add-rule": ListPlus,
  rules: ListFilter,
  hide: EyeOff,
  settings: Settings2,
  "saved-search": FileSearch,
  bot: Bot,
  bookmark: Bookmark,
  "bookmark-plus": BookmarkPlus,
  star: Star,
  "star-filled": Star,
  search: Search,
  refresh: RefreshCw,
  rss: Rss,
  plus: Plus,
  close: X,
  trash: Trash,
  sidebar: PanelLeft,
  keyboard: Keyboard,
  "arrow-left": ArrowLeft,
  "arrow-right": ArrowRight,
  "arrow-up": ArrowUp,
  "arrow-down": ArrowDown,
  grip: GripVertical,
  "chevron-down": ChevronDown,
  external: ExternalLink,
  download: Download,
  upload: Upload,
  phone: Smartphone,
  check: Check,
  select: SquareCheck,
  clock: Clock,
  book: BookOpen,
  link: Link,
  folder: Folder,
  palette: Palette,
  account: User,
  invite: MailPlus,
  unread: Mail,
  menu: Menu,
  tag: Tag,
  health: Activity,
  info: Info,
  compare: ArrowRightLeft,
  discussion: MessageSquareText,
  quote: Quote,
  note: StickyNote,
  more: Ellipsis,
};
</script>

<script lang="ts">
let { name, size = 20 }: { name: keyof typeof icons; size?: number } = $props();
const Glyph = $derived(icons[name]);
</script>

<Glyph
  {size}
  strokeWidth={1.65}
  fill={name === "pin-filled" || name === "star-filled" ? "currentColor" : "none"}
  aria-hidden="true" />
