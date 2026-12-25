export const slidePlacements = ['hero', 'right', 'left'] as const;
export const slideRatios = ['2:3', '3:4', '1:2', '16:6', '16:9', '1:1'] as const;
export const slideFits = ['contain', 'cover'] as const;

export type SlidePlacement = typeof slidePlacements[number];
export type SlideRatio = typeof slideRatios[number];
export type SlideFit = typeof slideFits[number];
export type SlidePresentationInput = {
  placement?: SlidePlacement | null;
  ratio?: SlideRatio | null;
  fit?: SlideFit | null;
  enabled?: boolean | null;
  priority?: number | null;
};

export function getSlidePresentation(input: SlidePresentationInput) {
  return {
    placement: input.placement ?? 'hero',
    ratio: input.ratio ?? (input.placement && input.placement !== 'hero' ? '2:3' : '16:6'),
    fit: input.fit ?? 'contain',
    enabled: input.enabled ?? true,
    priority: input.priority ?? 0,
  };
}

export function slideAspectRatio(ratio: SlideRatio) {
  const [width, height] = ratio.split(':').map(Number);
  return `${width} / ${height}`;
}
