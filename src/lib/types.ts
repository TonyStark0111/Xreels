export interface Reel {
  id: string;
  userName: string;
  avatar: string | null;
  videoUrl: string;
  sdUrl: string | null;
  poster: string | null;
  width: number;
  height: number;
  duration: number | null;
  tags: string[];
  views: number | null;
  createdAt: number | null; // unix seconds
  /** External creator profile (non-RedGIFs sources, e.g. xHamster). */
  profileUrl?: string | null;
  /** Canonical watch page on the source site (used for sharing). */
  sourceUrl?: string | null;
}

export interface FeedPage {
  items: Reel[];
  page: number;
  pages: number | null;
  total: number | null;
  nextPage: number | null;
}
