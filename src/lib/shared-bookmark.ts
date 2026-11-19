export interface SharedBookmark {
  source_url: string;
  passages: { quote: string; note: string | null }[];
}
