export interface EventCover {
  src: string;
  alt: string;
}

const CATEGORY_COVERS: Array<{ match: string; cover: EventCover }> = [
  {
    match: 'tech',
    cover: {
      src: '/images/cat-tech.jpg',
      alt: 'Technology conference stage and audience',
    },
  },
  {
    match: 'music',
    cover: {
      src: '/images/cat-music.jpg',
      alt: 'Live acoustic and jazz concert stage',
    },
  },
  {
    match: 'workshop',
    cover: {
      src: '/images/cat-workshop.jpg',
      alt: 'Hands-on workshop table in sunlit studio',
    },
  },
];

const DEFAULT_COVER: EventCover = {
  src: '/images/cat-default.jpg',
  alt: 'Modern cultural venue atrium',
};

export function getEventCover(category: string): EventCover {
  const normalized = category.trim().toLowerCase();
  const found = CATEGORY_COVERS.find((entry) => normalized.includes(entry.match));
  return found ? found.cover : DEFAULT_COVER;
}

export function formatFriendlyDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatBookingRef(
  bookingId: string,
  referenceCode?: string | null,
): string {
  if (referenceCode && referenceCode.trim().length > 0) {
    return `#${referenceCode.trim().toUpperCase()}`;
  }
  return `#EH-${bookingId.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}
