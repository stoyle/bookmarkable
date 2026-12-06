import { createContext } from "svelte";

export const [getFeedRefresh, setFeedRefresh] = createContext<{
  readonly checking: boolean;
  formatDate(date: Date): string;
  requestCheck(): void;
}>();
