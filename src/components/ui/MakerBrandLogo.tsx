import React, { useState } from 'react';

const MAKER_LOGO_SRC =
  '/assets/aistudio/Gemini_Generated_Image_vrhpfvvrhpfvvrhp_7f53ccfa.jpeg';

export interface MakerBrandLogoProps {
  /** Compact fits browser top bars; editor matches the tall embossed stage tabs */
  size?: 'browser' | 'editor';
  className?: string;
}

/**
 * Upper-left Maker brand crest using the custom compass-and-storybook logo,
 * color-adapted to match the app's pine-forest (#13261B) & sunlit gold (#F3C454) palette
 * across both light and dark modes.
 */
export const MakerBrandLogo: React.FC<MakerBrandLogoProps> = ({
  size = 'browser',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'editor'
      ? 'h-[52px] w-[72px] sm:h-[64px] sm:w-[88px] lg:h-[70px] lg:w-[96px] rounded-2xl'
      : 'h-12 w-[68px] sm:h-14 sm:w-[80px] rounded-2xl';

  return (
    <div
      className={`relative overflow-hidden shrink-0 select-none bg-[#102418] border-[2.5px] border-[#2F503B] dark:border-[#3D6B4E] shadow-[inset_0_1px_0_rgba(243,196,84,0.34),0_3px_0_rgba(10,20,14,0.48)] ${dims} ${className}`}
    >
      {!imgFailed ? (
        <>
          <img
            src={MAKER_LOGO_SRC}
            alt="Maker"
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover object-center scale-[1.32] brightness-[1.09] contrast-[1.06] saturate-[1.06] hue-rotate-[5deg] pointer-events-none"
          />
          {/* Subtle forest-green edge tint + warm gold inner bevel to harmonize with app chrome */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-[#F3C454]/25 bg-[radial-gradient(ellipse_at_center,transparent_58%,rgba(13,31,20,0.46)_100%)]"
          />
        </>
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center bg-[#13261B] text-[#F3C454] font-display font-black tracking-wider text-xs">
          <span>MAKER</span>
        </div>
      )}
    </div>
  );
};
