import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Maximize2, Smartphone, X } from 'lucide-react';
import { COPY } from '../i18n/translations';
import type { AppLang, AppPhoto } from '../types';

import heroPhotoImg from '../assets/images/saferoute_app_hero_1795839763245.jpg';
import nightWalkImg from '../assets/images/saferoute_night_walk_1795839763924.jpg';
import liveSyncImg from '../assets/images/saferoute_live_sync_1795839764383.jpg';
import routeCompareImg from '../assets/images/saferoute_route_compare_1795839764668.jpg';

interface AppShowcaseGalleryProps {
  lang: AppLang;
  onActivateFeature: (target: 'livemap' | 'routes' | 'safety') => void;
}

export const APP_PHOTOS: AppPhoto[] = [
  {
    id: 'photo-hero',
    title: 'Clear Color Routes',
    caption: 'See green bright roads, saffron other roads, and travel time before you leave.',
    src: heroPhotoImg,
    featureTarget: 'routes',
    ctaLabel: 'Plan Route',
  },
  {
    id: 'photo-night',
    title: 'Bright Roads & Open Shops',
    caption: 'Check street lights, open shops, and road notes shared by people nearby.',
    src: nightWalkImg,
    featureTarget: 'safety',
    ctaLabel: 'Read Road Notes',
  },
  {
    id: 'photo-sync',
    title: 'Share on Phone & Computer',
    caption: 'Send one link so family at home can watch your live pin move safely.',
    src: liveSyncImg,
    featureTarget: 'livemap',
    ctaLabel: 'Open Full Map',
  },
  {
    id: 'photo-compare',
    title: 'Compare Roads Side by Side',
    caption: 'Quickly see which road has better street lights and more open shops.',
    src: routeCompareImg,
    featureTarget: 'routes',
    ctaLabel: 'Compare Routes',
  },
];

const HI_PHOTO_TEXT: Record<string, { title: string; caption: string; cta: string }> = {
  'photo-hero': {
    title: 'साफ रंगों वाले रास्ते',
    caption: 'निकलने से पहले हरा सुरक्षित रास्ता, केसरिया रास्ता और समय देखें।',
    cta: 'रास्ता देखें',
  },
  'photo-night': {
    title: 'रोशनी वाली सड़कें और खुली दुकानें',
    caption: 'आस-पास की स्ट्रीट लाइट, खुली दुकानों और सड़क के नोट्स पढ़ें।',
    cta: 'नोट्स पढ़ें',
  },
  'photo-sync': {
    title: 'फोन और लैपटॉप पर लाइव शेयर',
    caption: 'एक लिंक भेजें ताकि घर वाले आपका लाइव पिन चलते हुए देख सकें।',
    cta: 'पूरा मैप खोलें',
  },
  'photo-compare': {
    title: 'रास्तों की सीधी तुलना',
    caption: 'तुरंत जानें किस सड़क पर ज़्यादा रोशनी और खुली दुकानें हैं।',
    cta: 'रास्ते मिलाएँ',
  },
};

export const AppShowcaseGallery: React.FC<AppShowcaseGalleryProps> = ({
  lang,
  onActivateFeature,
}) => {
  const t = COPY[lang];
  const [expandedPhoto, setExpandedPhoto] = useState<AppPhoto | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  return (
    <section id="app-photos" className="py-16 lg:py-20 border-t border-[#E2DED3]">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
        <div>
          <h2 className="font-display text-3xl lg:text-4xl font-semibold text-[#101B39] tracking-tight">
            {t.photosTitle}
          </h2>
          <p className="text-sm text-[#4A5368] mt-2 max-w-lg">{t.photosDesc}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-10">
        {APP_PHOTOS.map((photo, idx) => {
          const spanClass = idx === 0 || idx === 3 ? 'md:col-span-7' : 'md:col-span-5';
          const isFailed = failedImages[photo.id];
          const localized = lang === 'hi' ? HI_PHOTO_TEXT[photo.id] : null;
          const title = localized?.title || photo.title;
          const caption = localized?.caption || photo.caption;
          const ctaLabel = localized?.cta || photo.ctaLabel;

          return (
            <motion.article
              key={photo.id}
              whileHover={{ y: -3 }}
              transition={{ type: 'spring', stiffness: 300, damping: 26 }}
              className={`${spanClass} group flex flex-col gap-3.5`}
            >
              <div className="relative aspect-[16/10] w-full rounded-2xl bg-white p-1.5 border border-[#E2DED3] shadow-[0_10px_30px_-14px_rgba(16,27,57,0.12)] overflow-hidden">
                <div className="relative w-full h-full rounded-xl overflow-hidden bg-[#EFECE4]">
                  {!isFailed ? (
                    <img
                      src={photo.src}
                      alt={title}
                      referrerPolicy="no-referrer"
                      onError={() => setFailedImages((prev) => ({ ...prev, [photo.id]: true }))}
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.025]"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-[#EFECE4] p-6 text-center">
                      <Smartphone className="w-9 h-9 text-[#146C43] mb-2" />
                      <span className="text-sm font-semibold text-[#101B39]">{title}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setExpandedPhoto(photo)}
                    aria-label={`${t.zoom} ${title}`}
                    className="absolute top-3 right-3 min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/95 border border-[#E2DED3] text-xs font-semibold text-[#101B39] hover:bg-[#101B39] hover:text-white hover:border-[#101B39] transition-colors cursor-pointer shadow-sm"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>{t.zoom}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 px-0.5">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#101B39]">{title}</h3>
                  <p className="text-sm text-[#4A5368] mt-0.5">{caption}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onActivateFeature(photo.featureTarget)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#146C43] hover:text-[#101B39] transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-baseline"
                >
                  <span>{ctaLabel}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.article>
          );
        })}
      </div>

      <AnimatePresence>
        {expandedPhoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E172C]/70 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setExpandedPhoto(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="w-full max-w-4xl rounded-2xl bg-white border border-[#E2DED3] overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-[#E2DED3]">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#101B39]">
                    {(lang === 'hi' && HI_PHOTO_TEXT[expandedPhoto.id]?.title) || expandedPhoto.title}
                  </h3>
                  <p className="text-xs text-[#4A5368] mt-0.5">
                    {(lang === 'hi' && HI_PHOTO_TEXT[expandedPhoto.id]?.caption) ||
                      expandedPhoto.caption}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setExpandedPhoto(null)}
                  aria-label="Close photo preview"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#6B7280] hover:text-[#101B39] hover:bg-[#EFECE4] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="bg-[#EFECE4] flex items-center justify-center max-h-[70vh] overflow-hidden">
                <img
                  src={expandedPhoto.src}
                  alt={expandedPhoto.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full max-h-[70vh] object-contain"
                />
              </div>
              <div className="px-6 py-4 flex items-center justify-end gap-3 border-t border-[#E2DED3]">
                <button
                  type="button"
                  onClick={() => setExpandedPhoto(null)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-[#4A5368] hover:text-[#101B39] hover:bg-[#EFECE4] transition-colors cursor-pointer"
                >
                  {t.close}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = expandedPhoto.featureTarget;
                    setExpandedPhoto(null);
                    onActivateFeature(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#146C43] hover:bg-[#0F5333] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span>
                    {(lang === 'hi' && HI_PHOTO_TEXT[expandedPhoto.id]?.cta) ||
                      expandedPhoto.ctaLabel}
                  </span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
