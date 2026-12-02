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
}

export interface FeedPage {
  items: Reel[];
  page: number;
  pages: number | null;
  total: number | null;
  nextPage: number | null;
}

export interface Film {
  id: string;
  slug: string;
  title: string;
  thumb: string;
  duration: string | null;
  pageUrl: string;
  embedUrl: string;
}

export interface FilmPage {
  items: Film[];
  page: number;
  nextPage: number | null;
}

export interface FilmDetail extends Film {
  preview: string | null;
}
