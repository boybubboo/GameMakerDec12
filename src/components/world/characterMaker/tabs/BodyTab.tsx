import type { CharacterLimbProfile, CharacterMakerDoc, CharacterMuzzleConfig } from '../../../../types/maker';
import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  X,
} from 'lucide-react';
import {
  createDefaultSurfaceCoat,
  createMuzzlePreset,
  MUZZLE_PRESET_OPTIONS,
} from '../../../../three/characterMakerBuilder';
import { DressPanel } from '../DressPanel';
import type {
  CharacterBellyPatchShape,
  CharacterBodyPartKey,
  CharacterMaterialFinish,
  CharacterMuzzlePresetId,
  CharacterMuzzleSegment,
} from '../../../../types/maker';
import type { ResolvedCharacterExtras } from '../../../../three/characterMakerBuilder';
import { BODY_PART_ITEMS, MUZZLE_SEGMENT_LABELS, NOSTRIL_STYLE_OPTIONS } from '../constants';
import { setLimbProfile, applyMainBodyColor, updateHeadSegment, ProfileCurvePreview, MuzzleProfilePreview } from '../helpers';
import {
  DetailTextureControls,
  type ColorRowRenderer,
  type DocUpdater,
  type SliderRowRenderer,
} from '../uiControls';

export interface BodyTabProps {
  doc: CharacterMakerDoc;
  ext: ResolvedCharacterExtras;
  activePart: CharacterBodyPartKey;
  activeProfile: CharacterLimbProfile;
  selectBodyPart: (partKey: CharacterBodyPartKey, focusCamera?: boolean) => void;
  updateDoc: DocUpdater;
  applyMuzzleUpdate: (
    updater: (prev: CharacterMuzzleConfig) => CharacterMuzzleConfig,
    recordHistory?: boolean
  ) => void;
  renderSliderRow: SliderRowRenderer;
  renderColorRow: ColorRowRenderer;
  renderBrowRidgeToolSection: () => React.ReactNode;
  onReconformWardrobe: () => void;
}

export const BodyTab: React.FC<BodyTabProps> = ({
  doc,
  ext,
  activePart,
  activeProfile,
  selectBodyPart,
  updateDoc,
  applyMuzzleUpdate,
  renderSliderRow,
  renderColorRow,
  renderBrowRidgeToolSection,
  onReconformWardrobe,
}) => {
  const [proportionsOpen, setProportionsOpen] = useState(false);

  return (
                <>
                  {/* Active Segment Editor: 5-Segment Muzzle OR 3-Point Limb/Neck/Body Sculptor */}
                  <div className="p-3 rounded-2xl border-2 border-[#F3C454]/70 bg-[#F3C454]/10 dark:bg-[#17291E] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#171C18] dark:text-[#F3C454] truncate">
                        Segment: {BODY_PART_ITEMS.find((b) => b.key === activePart)?.label}
                      </span>
                      <select
                        value={activePart}
                        onChange={(e) => selectBodyPart(e.target.value as CharacterBodyPartKey)}
                        className="px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[11px] font-bold"
                      >
                        {BODY_PART_ITEMS.map((item) => (
                          <option key={item.key} value={item.key}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {activePart === 'muzzle' ? (
                      <>
                        <div className="grid grid-cols-3 gap-1">
                          {MUZZLE_PRESET_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                applyMuzzleUpdate(
                                  (prev) => createMuzzlePreset(opt.id as CharacterMuzzlePresetId, prev.color),
                                  true
                                )
                              }
                              className={`py-1 px-1.5 rounded-xl text-[10px] font-bold border truncate ${
                                ext.muzzle.preset === opt.id
                                  ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                              }`}
                              title={opt.label}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>

                        <MuzzleProfilePreview muzzle={ext.muzzle} />

                        {renderSliderRow(
                          'Muzzle Length',
                          ext.muzzle.length,
                          0,
                          0.26,
                          0.004,
                          (val) =>
                            applyMuzzleUpdate((prev) => ({
                              ...prev,
                              preset: val <= 0.01 ? 'none' : prev.preset === 'none' ? 'custom' : prev.preset,
                              length: val,
                            })),
                          'm'
                        )}

                        {ext.muzzle.length > 0.01 && (
                          <>
                            {renderSliderRow(
                              'Vertical Offset',
                              ext.muzzle.yOffset,
                              -0.08,
                              0.06,
                              0.002,
                              (val) => applyMuzzleUpdate((prev) => ({ ...prev, yOffset: val })),
                              'm'
                            )}
                            {renderSliderRow(
                              'Snout Tilt (Up ↔ Slope Down)',
                              ext.muzzle.tiltDeg,
                              -20,
                              35,
                              1,
                              (val) => applyMuzzleUpdate((prev) => ({ ...prev, tiltDeg: val })),
                              '°'
                            )}
                            {renderSliderRow(
                              'Bunny / Squirrel Cheek Split',
                              ext.muzzle.splitCleft,
                              0,
                              1.0,
                              0.02,
                              (val) => applyMuzzleUpdate((prev) => ({ ...prev, splitCleft: val }))
                            )}
                            {renderSliderRow(
                              'Lower Chin Cradle (Slim ↔ Plump)',
                              ext.muzzle.chinSize ?? (ext.muzzle.preset === 'horseMuzzle' ? 1.14 : 1.0),
                              0.5,
                              1.6,
                              0.02,
                              (val) => applyMuzzleUpdate((prev) => ({ ...prev, chinSize: val })),
                              '×'
                            )}

                            <div className="space-y-2 pt-1 border-t border-[#365B43]/60">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#3C5C47] dark:text-[#9CB0A3]">
                                5-Segment Width &amp; Height Shaping
                              </div>
                              {ext.muzzle.segments.map((seg, segIdx) => (
                                <div
                                  key={segIdx}
                                  className="p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] space-y-1.5"
                                >
                                  <div className="text-[10px] font-extrabold text-[#1D8A52] dark:text-[#F3C454]">
                                    {MUZZLE_SEGMENT_LABELS[segIdx]}
                                  </div>
                                  {renderSliderRow(
                                    'Width (X)',
                                    seg.rx,
                                    0.012,
                                    0.15,
                                    0.001,
                                    (val) =>
                                      applyMuzzleUpdate((prev) => {
                                        const segs = [...prev.segments] as [
                                          CharacterMuzzleSegment,
                                          CharacterMuzzleSegment,
                                          CharacterMuzzleSegment,
                                          CharacterMuzzleSegment,
                                          CharacterMuzzleSegment
                                        ];
                                        segs[segIdx] = { ...segs[segIdx], rx: val };
                                        return {
                                          ...prev,
                                          preset: prev.preset === 'horseMuzzle' ? 'horseMuzzle' : 'custom',
                                          segments: segs,
                                        };
                                      }),
                                    'm'
                                  )}
                                  {renderSliderRow(
                                    'Height (Y)',
                                    seg.ry,
                                    0.012,
                                    0.14,
                                    0.001,
                                    (val) =>
                                      applyMuzzleUpdate((prev) => {
                                        const segs = [...prev.segments] as [
                                          CharacterMuzzleSegment,
                                          CharacterMuzzleSegment,
                                          CharacterMuzzleSegment,
                                          CharacterMuzzleSegment,
                                          CharacterMuzzleSegment
                                        ];
                                        segs[segIdx] = { ...segs[segIdx], ry: val };
                                        return {
                                          ...prev,
                                          preset: prev.preset === 'horseMuzzle' ? 'horseMuzzle' : 'custom',
                                          segments: segs,
                                        };
                                      }),
                                    'm'
                                  )}
                                </div>
                              ))}
                            </div>

                            {renderColorRow('Muzzle Color', ext.muzzle.color, (hex) =>
                              applyMuzzleUpdate((prev) => ({ ...prev, color: hex }))
                            )}

                            <div className="p-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] space-y-2">
                              <label className="flex items-center justify-between text-xs font-extrabold cursor-pointer">
                                <span>Muzzle Nostrils (Horse / Cow / Bull)</span>
                                <input
                                  type="checkbox"
                                  checked={ext.nostrilsEnabled}
                                  onChange={(e) =>
                                    updateDoc((d) => ({ ...d, nostrilsEnabled: e.target.checked }), true)
                                  }
                                  className="accent-[#2BB673]"
                                />
                              </label>
                              {ext.nostrilsEnabled && (
                                <div className="space-y-2 pt-1 border-t border-[#365B43]/50">
                                  <div className="grid grid-cols-4 gap-1">
                                    {NOSTRIL_STYLE_OPTIONS.map((opt) => (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => updateDoc((d) => ({ ...d, nostrilStyle: opt.id }), true)}
                                        className={`py-1 px-1.5 rounded-xl text-[10px] font-bold border ${
                                          ext.nostrilStyle === opt.id
                                            ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                            : 'bg-[#D1E2CE] dark:bg-[#0F1C14] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    ))}
                                  </div>
                                  {renderSliderRow(
                                    'Recess Hole Depth',
                                    ext.nostrilDepth,
                                    0,
                                    1.0,
                                    0.02,
                                    (val) => updateDoc((d) => ({ ...d, nostrilDepth: val }))
                                  )}
                                  {renderSliderRow(
                                    'Border Puff (Flush ↔ Plump Donut)',
                                    ext.nostrilRimPuff,
                                    0,
                                    1.5,
                                    0.02,
                                    (val) => updateDoc((d) => ({ ...d, nostrilRimPuff: val })),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Border Width (Thin ↔ Wide)',
                                    ext.nostrilRimWidth,
                                    0.3,
                                    2.2,
                                    0.05,
                                    (val) => updateDoc((d) => ({ ...d, nostrilRimWidth: val })),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Border Thickness (Flat ↔ Thick)',
                                    ext.nostrilRimThickness,
                                    0.2,
                                    2.2,
                                    0.05,
                                    (val) => updateDoc((d) => ({ ...d, nostrilRimThickness: val })),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Border Blend Softness',
                                    ext.nostrilEdgeSoftness,
                                    0,
                                    1.0,
                                    0.02,
                                    (val) => updateDoc((d) => ({ ...d, nostrilEdgeSoftness: val }))
                                  )}
                                  {renderSliderRow(
                                    'Hole Master Size',
                                    ext.nostrilSize,
                                    0.4,
                                    2.2,
                                    0.05,
                                    (val) => updateDoc((d) => ({ ...d, nostrilSize: val })),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Hole Width',
                                    ext.nostrilScaleX,
                                    0.4,
                                    2.5,
                                    0.05,
                                    (val) => updateDoc((d) => ({ ...d, nostrilScaleX: val })),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Hole Height',
                                    ext.nostrilScaleY,
                                    0.4,
                                    2.5,
                                    0.05,
                                    (val) => updateDoc((d) => ({ ...d, nostrilScaleY: val })),
                                    '×'
                                  )}
                                  {renderSliderRow(
                                    'Left / Right Spread',
                                    ext.nostrilSideAngleDeg,
                                    2,
                                    98,
                                    1,
                                    (val) => updateDoc((d) => ({ ...d, nostrilSideAngleDeg: val })),
                                    '°'
                                  )}
                                  {renderSliderRow(
                                    'Height (Up / Down)',
                                    ext.nostrilHeightOffset,
                                    -0.04,
                                    0.05,
                                    0.002,
                                    (val) => updateDoc((d) => ({ ...d, nostrilHeightOffset: val })),
                                    'm'
                                  )}
                                  {renderSliderRow(
                                    'Forward / Back',
                                    ext.nostrilForwardOffset,
                                    -0.06,
                                    0.05,
                                    0.002,
                                    (val) => updateDoc((d) => ({ ...d, nostrilForwardOffset: val })),
                                    'm'
                                  )}
                                  {renderSliderRow(
                                    'In / Out Depth',
                                    ext.nostrilSurfaceOffset,
                                    -0.014,
                                    0.014,
                                    0.0005,
                                    (val) => updateDoc((d) => ({ ...d, nostrilSurfaceOffset: val })),
                                    'm'
                                  )}
                                  {renderColorRow('Nostril Hole Color', ext.nostrilColor, (hex) =>
                                    updateDoc((d) => ({ ...d, nostrilColor: hex }))
                                  )}
                                </div>
                              )}
                            </div>
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        {(activePart === 'head' || activePart === 'headCrown' || activePart === 'headJaw') && (
                          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43]">
                            {(
                              [
                                { key: 'head', label: 'Main Skull' },
                                { key: 'headCrown', label: 'Crown / Brow' },
                                { key: 'headJaw', label: 'Jaw / Chin' },
                              ] as const
                            ).map((seg) => (
                              <button
                                key={seg.key}
                                type="button"
                                onClick={() => selectBodyPart(seg.key)}
                                className={`py-1 px-1 rounded-lg text-[10px] font-extrabold transition-colors truncate ${
                                  activePart === seg.key
                                    ? 'bg-[#F3C454] text-[#171C18]'
                                    : 'text-slate-500 dark:text-[#8D95AA] hover:text-slate-900 dark:hover:text-white'
                                }`}
                              >
                                {seg.label}
                              </button>
                            ))}
                          </div>
                        )}

                        <ProfileCurvePreview profile={activeProfile} />

                        {renderSliderRow(
                          'Start Thickness (Root)',
                          activeProfile.startRadius,
                          0.012,
                          0.32,
                          activePart === 'neck' ? 0.002 : 0.003,
                          (val) =>
                            updateDoc((d) => setLimbProfile(d, activePart, (p) => ({ ...p, startRadius: val }))),
                          'm'
                        )}
                        {renderSliderRow(
                          'Middle Thickness (Bulge / Pinch)',
                          activeProfile.midRadius,
                          0.012,
                          0.34,
                          activePart === 'neck' ? 0.002 : 0.003,
                          (val) =>
                            updateDoc((d) => setLimbProfile(d, activePart, (p) => ({ ...p, midRadius: val }))),
                          'm'
                        )}
                        {renderSliderRow(
                          'End Thickness (Tip)',
                          activeProfile.endRadius,
                          0.012,
                          0.3,
                          activePart === 'neck' ? 0.002 : 0.003,
                          (val) =>
                            updateDoc((d) => setLimbProfile(d, activePart, (p) => ({ ...p, endRadius: val }))),
                          'm'
                        )}
                        {renderSliderRow(
                          'Curvature Transition (Scoop ↔ Plump)',
                          activeProfile.curvature,
                          -1.0,
                          1.0,
                          0.05,
                          (val) =>
                            updateDoc((d) => setLimbProfile(d, activePart, (p) => ({ ...p, curvature: val })))
                        )}
                        {renderSliderRow(
                          'Segment Length',
                          activeProfile.length,
                          activePart === 'neck' ? 0 : 0.02,
                          activePart === 'neck' ? 1.05 : 0.85,
                          activePart === 'neck' ? 0.005 : 0.01,
                          (val) =>
                            updateDoc((d) => setLimbProfile(d, activePart, (p) => ({ ...p, length: val }))),
                          'm'
                        )}
                        {activePart === 'neck' && (
                          <div className="space-y-1">
                            {renderSliderRow(
                              'Head / Neck Height (Sink ↔ Raise)',
                              doc.headHeightOffset ?? 0,
                              -0.28,
                              0.16,
                              0.004,
                              (val) => updateDoc((d) => ({ ...d, headHeightOffset: val })),
                              'm'
                            )}
                            <p className="text-[10px] leading-snug text-slate-500 dark:text-[#8D95AA]">
                              Negative values tuck the head straight down onto the shoulders.
                            </p>
                          </div>
                        )}
                        {activePart === 'upperArm' &&
                          renderSliderRow(
                            'Shoulder / Arm Height (Down ↔ Up)',
                            doc.shoulderHeightOffset ?? 0,
                            -0.08,
                            0.18,
                            0.004,
                            (val) => updateDoc((d) => ({ ...d, shoulderHeightOffset: val })),
                            'm'
                          )}
                        {activeProfile.squashX !== undefined &&
                          renderSliderRow(
                            'Width Ovalness (X)',
                            activeProfile.squashX,
                            0.6,
                            1.65,
                            0.02,
                            (val) =>
                              updateDoc((d) => setLimbProfile(d, activePart, (p) => ({ ...p, squashX: val })))
                          )}
                        {activeProfile.squashZ !== undefined &&
                          renderSliderRow(
                            'Depth Ovalness (Z)',
                            activeProfile.squashZ,
                            0.6,
                            1.65,
                            0.02,
                            (val) =>
                              updateDoc((d) => setLimbProfile(d, activePart, (p) => ({ ...p, squashZ: val })))
                          )}
                        {(activePart === 'headCrown' || activePart === 'headJaw') && (() => {
                          const hSeg =
                            activePart === 'headCrown' ? ext.headCrown : ext.headJaw;
                          return (
                            <div className="space-y-2.5 pt-2 border-t border-[#365B43]/60">
                              {renderSliderRow(
                                'Vertical Offset (Y)',
                                hSeg.offsetY,
                                -0.14,
                                0.18,
                                0.004,
                                (val) =>
                                  updateDoc((d) => updateHeadSegment(d, activePart, { offsetY: val })),
                                'm'
                              )}
                              {renderSliderRow(
                                'Forward / Back Offset (Z)',
                                hSeg.offsetZ,
                                -0.14,
                                0.16,
                                0.004,
                                (val) =>
                                  updateDoc((d) => updateHeadSegment(d, activePart, { offsetZ: val })),
                                'm'
                              )}
                              {renderSliderRow(
                                'Clay Blend Tightness',
                                hSeg.blendScale,
                                0.15,
                                1.0,
                                0.04,
                                (val) =>
                                  updateDoc((d) => updateHeadSegment(d, activePart, { blendScale: val }))
                              )}
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>

                  {/* Lower Face Silhouette (whole-head flow width & curved-rectangle shaping) */}
                  {(activePart === 'head' || activePart === 'headCrown' || activePart === 'headJaw') && (
                    <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-xs font-extrabold">Lower Face Silhouette</div>
                          <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3]">
                            Smooth whole-head lower width &amp; bottom-heavy curved rectangle shape
                          </div>
                        </div>
                        {(Math.abs(doc.faceLowerWidth ?? 0) > 0.005 ||
                          (doc.faceLowerSquareness ?? 0) > 0.005 ||
                          Math.abs(doc.faceChinFlatten ?? 0) > 0.005) && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDoc(
                                (d) => ({
                                  ...d,
                                  faceLowerWidth: 0,
                                  faceLowerSquareness: 0,
                                  faceChinFlatten: 0,
                                }),
                                true
                              )
                            }
                            className="px-2 py-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[10px] font-bold hover:border-[#F3C454]"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                      {renderSliderRow(
                        'Lower Face Width (Narrow ↔ Wide)',
                        doc.faceLowerWidth ?? 0,
                        -0.45,
                        1.0,
                        0.02,
                        (val) => updateDoc((d) => ({ ...d, faceLowerWidth: val }))
                      )}
                      {renderSliderRow(
                        'Lower Face Shape (Oval ↔ Curved Rect)',
                        doc.faceLowerSquareness ?? 0,
                        0,
                        1.25,
                        0.03,
                        (val) => updateDoc((d) => ({ ...d, faceLowerSquareness: val }))
                      )}
                      {renderSliderRow(
                        'Chin Base (Round ↔ Flat)',
                        doc.faceChinFlatten ?? 0,
                        -0.35,
                        1.25,
                        0.03,
                        (val) => updateDoc((d) => ({ ...d, faceChinFlatten: val }))
                      )}
                    </div>
                  )}

                  {/* Lower-Head Organic Cheek Puffs (when Head/Crown/Jaw active) */}
                  {(activePart === 'head' || activePart === 'headCrown' || activePart === 'headJaw') && (
                    <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold">Lower Cheek Puffs</span>
                        {(doc.cheekPuff ?? 0) > 0.005 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDoc(
                                (d) => ({
                                  ...d,
                                  cheekPuff: 0,
                                  cheekPosY: 0,
                                  cheekPosX: 0,
                                  cheekPosZ: 0,
                                }),
                                true
                              )
                            }
                            className="px-2 py-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[10px] font-bold hover:border-[#F3C454]"
                          >
                            Reset
                          </button>
                        )}
                      </div>
                      {renderSliderRow(
                        'Cheek Puff Size (Unseen ↔ Plump)',
                        doc.cheekPuff ?? 0,
                        0,
                        1.35,
                        0.03,
                        (val) => updateDoc((d) => ({ ...d, cheekPuff: val }))
                      )}
                      {(doc.cheekPuff ?? 0) > 0.005 && (
                        <>
                          {renderSliderRow(
                            'Cheek Vertical Position (Down ↔ Up)',
                            doc.cheekPosY ?? 0,
                            -0.06,
                            0.06,
                            0.002,
                            (val) => updateDoc((d) => ({ ...d, cheekPosY: val })),
                            'm'
                          )}
                          {renderSliderRow(
                            'Cheek Horizontal Spread (In ↔ Out)',
                            doc.cheekPosX ?? 0,
                            -0.05,
                            0.06,
                            0.002,
                            (val) => updateDoc((d) => ({ ...d, cheekPosX: val })),
                            'm'
                          )}
                          {renderSliderRow(
                            'Cheek Forward Depth (Back ↔ Out)',
                            doc.cheekPosZ ?? 0,
                            -0.04,
                            0.06,
                            0.002,
                            (val) => updateDoc((d) => ({ ...d, cheekPosZ: val })),
                            'm'
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* Sculpted Brow Ridges (when Head/Crown/Jaw active) */}
                  {(activePart === 'head' || activePart === 'headCrown' || activePart === 'headJaw') &&
                    renderBrowRidgeToolSection()}

                  {/* DRESS Panel: Modular conforming clothing with Fit sliders & Reconform */}
                  <DressPanel
                    doc={doc}
                    updateDoc={updateDoc}
                    onReconform={onReconformWardrobe}
                    renderSliderRow={renderSliderRow}
                    renderColorRow={renderColorRow}
                  />

                  {/* Stance & Belly Patch (collapsed by default to keep DRESS front and center) */}
                  <div className="rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] overflow-hidden">
                    <div className="flex items-center justify-between gap-2 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => setProportionsOpen((prev) => !prev)}
                        className="flex items-center gap-1.5 text-left flex-1 min-w-0"
                        aria-expanded={proportionsOpen}
                      >
                        {proportionsOpen ? (
                          <ChevronDown className="w-3.5 h-3.5 text-[#2F503B] dark:text-[#F3C454] shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[#2F503B] dark:text-[#F3C454] shrink-0" />
                        )}
                        <span className="text-xs font-extrabold truncate">
                          Proportions &amp; Belly Patch
                        </span>
                      </button>
                      {activePart !== 'muzzle' && (
                        <button
                          type="button"
                          onClick={() => selectBodyPart('muzzle')}
                          className="px-2 py-0.5 rounded-lg bg-[#F3C454] border border-[#2F503B] text-[#171C18] text-[10px] font-extrabold hover:bg-[#F7D174] transition-colors shrink-0"
                        >
                          5-Seg Muzzle
                        </button>
                      )}
                    </div>
                    {proportionsOpen && (
                      <div className="px-3 pb-3 pt-1 space-y-3 border-t border-[#365B43]/50">
                    {renderSliderRow(
                      'Shoulder Width',
                      doc.shoulderWidth,
                      0.1,
                      0.36,
                      0.01,
                      (val) => updateDoc((d) => ({ ...d, shoulderWidth: val })),
                      'm'
                    )}
                    {renderSliderRow(
                      'Shoulder / Arm Height (Down ↔ Up)',
                      doc.shoulderHeightOffset ?? 0,
                      -0.08,
                      0.18,
                      0.004,
                      (val) => updateDoc((d) => ({ ...d, shoulderHeightOffset: val })),
                      'm'
                    )}
                    {renderSliderRow(
                      'Shoulder Drape (Defined ↔ Gentle)',
                      doc.shoulderDrape ?? 0,
                      0,
                      1.0,
                      0.03,
                      (val) => updateDoc((d) => ({ ...d, shoulderDrape: val }))
                    )}
                    {renderSliderRow(
                      'Belly Flow Curve (Flat ↔ Curvy)',
                      doc.bellyForwardCurve ?? 0,
                      0,
                      1.0,
                      0.03,
                      (val) => updateDoc((d) => ({ ...d, bellyForwardCurve: val }))
                    )}
                    {renderSliderRow(
                      'Head / Neck Height (Sink ↔ Raise)',
                      doc.headHeightOffset ?? 0,
                      -0.28,
                      0.16,
                      0.004,
                      (val) => updateDoc((d) => ({ ...d, headHeightOffset: val })),
                      'm'
                    )}
                    {renderSliderRow(
                      'Leg Stance Width',
                      doc.legStanceWidth,
                      0.07,
                      0.26,
                      0.005,
                      (val) => updateDoc((d) => ({ ...d, legStanceWidth: val })),
                      'm'
                    )}
                    <div className="space-y-1">
                      {renderSliderRow(
                        'Arm Angle (Outward ↔ Down)',
                        doc.armSpreadDeg,
                        -30,
                        68,
                        1,
                        (val) => updateDoc((d) => ({ ...d, armSpreadDeg: val })),
                        '°'
                      )}
                      <p className="text-[10px] leading-snug text-slate-500 dark:text-[#8D95AA]">
                        Pivots arms at shoulders &amp; saves into Idle, Walk, Run &amp; in-game.
                      </p>
                    </div>
                    <label className="flex items-center justify-between text-xs font-bold pt-1">
                      <span>Creature Belly Patch</span>
                      <input
                        type="checkbox"
                        checked={doc.bellyPatchEnabled}
                        onChange={(e) =>
                          updateDoc((d) => ({ ...d, bellyPatchEnabled: e.target.checked }), true)
                        }
                        className="accent-[#2BB673]"
                      />
                    </label>
                    {doc.bellyPatchEnabled && (
                      <>
                        {renderColorRow('Belly Patch Color', doc.bellyColor, (hex) =>
                          updateDoc((d) => ({ ...d, bellyColor: hex }))
                        )}
                        {(ext.surfaceCoat.mode.startsWith('fur') ||
                          ext.surfaceCoat.mode.startsWith('feathers')) && (
                          <div className="space-y-2 pl-2 border-l-2 border-[#365B43]">
                            <label className="flex items-center justify-between text-[11px] font-bold cursor-pointer">
                              <span>
                                Separate Belly{' '}
                                {ext.surfaceCoat.mode.startsWith('feathers') ? 'Feather' : 'Fur'} Color
                              </span>
                              <input
                                type="checkbox"
                                checked={Boolean(ext.surfaceCoat.useBellyFurColor)}
                                onChange={(e) =>
                                  updateDoc(
                                    (d) => ({
                                      ...d,
                                      surfaceCoat: {
                                        ...(d.surfaceCoat ?? createDefaultSurfaceCoat()),
                                        useBellyFurColor: e.target.checked,
                                      },
                                    }),
                                    true
                                  )
                                }
                                  className="accent-[#2BB673]"
                              />
                            </label>
                            {ext.surfaceCoat.useBellyFurColor && (
                              <>
                                {renderColorRow(
                                  ext.surfaceCoat.mode.startsWith('feathers')
                                    ? 'Belly Feather Base Color'
                                    : 'Belly Fur Base Color',
                                  ext.surfaceCoat.bellyFurColor ?? doc.bellyColor,
                                  (hex) =>
                                    updateDoc((d) => ({
                                      ...d,
                                      surfaceCoat: {
                                        ...(d.surfaceCoat ?? createDefaultSurfaceCoat()),
                                        bellyFurColor: hex,
                                      },
                                    }))
                                )}
                                {renderColorRow(
                                  ext.surfaceCoat.mode.startsWith('feathers')
                                    ? 'Belly Feather Tip Color'
                                    : 'Belly Fur Tip Color',
                                  ext.surfaceCoat.bellyFurTipColor ??
                                    ext.surfaceCoat.bellyFurColor ??
                                    doc.bellyColor,
                                  (hex) =>
                                    updateDoc((d) => ({
                                      ...d,
                                      surfaceCoat: {
                                        ...(d.surfaceCoat ?? createDefaultSurfaceCoat()),
                                        bellyFurTipColor: hex,
                                      },
                                    }))
                                )}
                              </>
                            )}
                          </div>
                        )}
                        <div className="space-y-1.5">
                          <div className="text-[10px] font-bold text-slate-500 dark:text-[#8D95AA]">
                            Patch Silhouette Shape
                          </div>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                { id: 'oval', label: 'Oval' },
                                { id: 'chestBib', label: 'Chest Bib' },
                                { id: 'teardrop', label: 'Teardrop' },
                                { id: 'shield', label: 'Shield' },
                                { id: 'hourglass', label: 'Hourglass' },
                              ] as { id: CharacterBellyPatchShape; label: string }[]
                            ).map((shapeOpt) => {
                              const activeShape =
                                doc.bellyPatchShape ??
                                (doc.handStyle === 'birdWing' || ext.beakStyle !== 'none'
                                  ? 'chestBib'
                                  : 'oval');
                              return (
                                <button
                                  key={shapeOpt.id}
                                  type="button"
                                  onClick={() =>
                                    updateDoc((d) => ({ ...d, bellyPatchShape: shapeOpt.id }), true)
                                  }
                                  className={`py-1 px-1.5 rounded-lg text-[10px] font-bold border transition-colors ${
                                    activeShape === shapeOpt.id
                                      ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                      : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-800 dark:text-[#CBE0D2]'
                                  }`}
                                >
                                  {shapeOpt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        {renderSliderRow(
                          'Chest / Top Coverage',
                          doc.bellyPatchTopHeight ??
                            (doc.presetId === 'storyOwl'
                              ? 0.42
                              : doc.handStyle === 'birdWing' || ext.beakStyle !== 'none'
                                ? 0.22
                                : 0.05),
                          -0.35,
                          1.0,
                          0.02,
                          (val) => updateDoc((d) => ({ ...d, bellyPatchTopHeight: val }))
                        )}
                        {renderSliderRow(
                          'Lower Belly Reach',
                          doc.bellyPatchBottomReach ?? 0.0,
                          -0.35,
                          0.65,
                          0.02,
                          (val) => updateDoc((d) => ({ ...d, bellyPatchBottomReach: val }))
                        )}
                        {renderSliderRow(
                          'Belly Top Reach (Chest → Mouth)',
                          doc.bellyPatchTopReach ?? 0,
                          0,
                          1,
                          0.02,
                          (val) => updateDoc((d) => ({ ...d, bellyPatchTopReach: val }))
                        )}
                        {renderSliderRow(
                          'Belly Patch Width',
                          doc.bellyPatchWidth ?? 1.0,
                          0.45,
                          1.65,
                          0.05,
                          (val) => updateDoc((d) => ({ ...d, bellyPatchWidth: val })),
                          '×'
                        )}
                        {renderSliderRow(
                          'Border Crispness',
                          doc.bellyPatchEdgeCrispness ?? 0.78,
                          0.0,
                          1.0,
                          0.02,
                          (val) => updateDoc((d) => ({ ...d, bellyPatchEdgeCrispness: val }))
                        )}
                      </>
                    )}
                      </div>
                    )}
                  </div>

                  {/* Organic Mesh Smoothness & Resolution Flow */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-extrabold">Surface &amp; Mesh Smoothness</div>
                      {(doc.meshSmoothness ?? 0.62) !== 0.62 && (
                        <button
                          type="button"
                          onClick={() => updateDoc((d) => ({ ...d, meshSmoothness: 0.62 }), true)}
                          className="px-2 py-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[10px] font-bold hover:border-[#F3C454]"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3] leading-snug">
                      Relaxes sharp polygon creases and smooths segmented contours (cheeks, belly, limbs) into gentle organic curves.
                    </div>
                    {renderSliderRow(
                      'Surface Smoothness (Crisp ↔ Smooth)',
                      doc.meshSmoothness ?? 0.62,
                      0.0,
                      1.0,
                      0.02,
                      (val) => updateDoc((d) => ({ ...d, meshSmoothness: val }))
                    )}
                  </div>

                  {/* Body & Skin Surface Finish (Matte <-> Shiny, Metallic, Grain) */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
                    <div className="text-xs font-extrabold">Body &amp; Skin Surface Finish</div>
                    <DetailTextureControls
                      doc={doc}
                      ext={ext}
                      detailKey="body"
                      title="Skin / Clay Finish"
                      grainLabel="Skin / Clay Grain"
                      updateDoc={updateDoc}
                      renderSliderRow={renderSliderRow}
                    />
                  </div>
                </>
  );
};
