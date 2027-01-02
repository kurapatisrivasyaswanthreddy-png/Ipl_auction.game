import { describe, expect, it } from 'vitest';
import { PLAYER_PHOTOS } from './playerPhotos';

describe('player photos', () => {
  // If the photo list is ever generated again, these must not come back.
  it('leaves out the Wikidata matches that were wrong', () => {
    const files = Object.values(PLAYER_PHOTOS).map((p) => p.source);
    for (const wrong of [
      'File:Jamie_Overton.jpg', // was on Craig Overton
      'File:BrianLaraUkexpatCropped.jpg', // was on Shivnarine Chanderpaul
      'File:Sachin_Tendulkar_family_%28cropped%29.jpg', // Arjun Tendulkar as a child
      'File:Casual_look_of_Thalaivan_2014-02-10_00-07.jpg', // not confirmed as T Sargunam
    ]) {
      expect(files.some((f) => f.endsWith(wrong))).toBe(false);
    }
  });

  it('never uses one photo for two players', () => {
    const files = Object.values(PLAYER_PHOTOS).map((p) => p.source);
    expect(new Set(files).size).toBe(files.length);
  });
});
