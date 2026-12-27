export type DraftFields = {
  name: string;
  rating: number;
  recommendation: string;
  latitude: number;
  longitude: number;
};

export type DraftField = 'name' | 'rating' | 'recommendation' | 'location';

export type DraftErrors = Partial<Record<DraftField, string>>;

export type SpotDraftValue = {
  name: string;
  rating: number;
  recommendation: string | null;
  latitude: number;
  longitude: number;
};

export type SpotDraftResult = { errors: DraftErrors; value?: SpotDraftValue };

const NAME_MAX = 80;
const RECOMMENDATION_MAX = 1000;
const LATITUDE_MAX = 90;
const LONGITUDE_MAX = 180;
const RATING_MIN = 1;
const RATING_MAX = 5;

const length = (text: string): number => [...text].length;

/** Client-side mirror of the API rules, checked against contracts/spot-input-cases.json. */
export const SpotDraft = {
  validate(draft: DraftFields): SpotDraftResult {
    const errors: DraftErrors = {};
    const name = draft.name.trim().normalize('NFC');
    if (length(name) === 0 || length(name) > NAME_MAX) {
      errors.name = 'INVALID_SPOT_NAME';
    }
    const { rating } = draft;
    if (!Number.isInteger(rating) || rating < RATING_MIN || rating > RATING_MAX) {
      errors.rating = 'INVALID_RATING';
    }
    const recommendation = draft.recommendation.normalize('NFC');
    if (length(recommendation) > RECOMMENDATION_MAX) {
      errors.recommendation = 'INVALID_RECOMMENDATION';
    }
    const { latitude, longitude } = draft;
    if (
      !Number.isFinite(latitude) ||
      Math.abs(latitude) > LATITUDE_MAX ||
      !Number.isFinite(longitude) ||
      Math.abs(longitude) > LONGITUDE_MAX
    ) {
      errors.location = 'INVALID_LOCATION';
    }
    if (Object.keys(errors).length > 0) return { errors };
    return {
      errors,
      value: {
        name,
        rating,
        recommendation: recommendation.trim() === '' ? null : recommendation,
        latitude,
        longitude,
      },
    };
  },
};
