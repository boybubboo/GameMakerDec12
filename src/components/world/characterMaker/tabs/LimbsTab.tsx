import type { CharacterMakerDoc } from '../../../../types/maker';
import React from 'react';
import {
  Hand,
} from 'lucide-react';
import type { ResolvedCharacterExtras } from '../../../../three/characterMakerBuilder';
import { HAND_OPTIONS, FOOT_OPTIONS } from '../constants';
import type { ColorRowRenderer, DocUpdater, SliderRowRenderer } from '../uiControls';

export interface LimbsTabProps {
  doc: CharacterMakerDoc;
  ext: ResolvedCharacterExtras;
  updateDoc: DocUpdater;
  renderSliderRow: SliderRowRenderer;
  renderColorRow: ColorRowRenderer;
  previewHeldObject?: boolean;
  onTogglePreviewHeldObject?: () => void;
}

const HAND_GRIP_PRESETS: { label: string; value: number }[] = [
  { label: 'Open', value: 0 },
  { label: 'Relaxed', value: 0.18 },
  { label: 'Grip', value: 0.76 },
  { label: 'Fist', value: 1.0 },
];

export const LimbsTab: React.FC<LimbsTabProps> = ({
  doc,
  ext,
  updateDoc,
  renderSliderRow,
  renderColorRow,
  previewHeldObject = false,
  onTogglePreviewHeldObject,
}) => (
                <>
                  {/* Hands (2..5 Fingers with Thumb, Paw, Claw, Hoof) */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <div className="text-xs font-extrabold">Hands &amp; Fingers (With Thumb)</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {HAND_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateDoc((d) => ({ ...d, handStyle: opt.id }), true)}
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border text-left ${
                            doc.handStyle === opt.id
                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {renderSliderRow(
                      'Hand Size',
                      doc.handScale,
                      0.65,
                      1.65,
                      0.05,
                      (val) => updateDoc((d) => ({ ...d, handScale: val })),
                      '×'
                    )}
                    {doc.handStyle.startsWith('fingers') && (
                      <>
                        {renderSliderRow(
                          'Finger Spread',
                          doc.fingerSpread,
                          0.1,
                          1.0,
                          0.05,
                          (val) => updateDoc((d) => ({ ...d, fingerSpread: val }))
                        )}
                        <div className="pt-2 border-t border-[#365B43]/60 space-y-2.5">
                          <div className="text-[11px] font-extrabold text-[#3C5C47] dark:text-[#CBE0D2]">
                            Palm, Wrist &amp; Thumb Ball
                          </div>
                          {renderSliderRow(
                            'Palm Base Thickness (Wrist Match)',
                            ext.palmBaseThickness,
                            0.55,
                            1.65,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, palmBaseThickness: val })),
                            '×'
                          )}
                          {renderSliderRow(
                            'Hand Length',
                            ext.handLength,
                            0.6,
                            1.5,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, handLength: val })),
                            '×'
                          )}
                          {renderSliderRow(
                            'Palm Thickness',
                            ext.palmThickness,
                            0.6,
                            1.6,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, palmThickness: val })),
                            '×'
                          )}
                          {renderSliderRow(
                            'Palm Roundness',
                            ext.palmRoundness,
                            0,
                            1,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, palmRoundness: val }))
                          )}
                          {renderSliderRow(
                            'Thumb Ball Size',
                            ext.ballSize,
                            0.5,
                            1.65,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, ballSize: val })),
                            '×'
                          )}
                          {renderSliderRow(
                            'Thumb Ball Depth (Sink)',
                            ext.ballDepth,
                            0,
                            1,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, ballDepth: val }))
                          )}
                        </div>
                        <div className="pt-2 border-t border-[#365B43]/40 space-y-2.5">
                          <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                            Fingers &amp; Thumb Fit
                          </div>
                          {renderSliderRow(
                            'Finger Length',
                            ext.fingerLength,
                            0.6,
                            1.5,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, fingerLength: val })),
                            '×'
                          )}
                          {renderSliderRow(
                            'Finger Chubbiness / Thickness',
                            ext.fingerThickness,
                            0.5,
                            2.5,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, fingerThickness: val })),
                            '×'
                          )}
                          {renderSliderRow(
                            'Fingertip Puff (Spherical Bulb)',
                            ext.fingertipPuff,
                            0,
                            1.5,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, fingertipPuff: val }))
                          )}
                          {renderSliderRow(
                            'Finger Depth (Lengthwise)',
                            ext.fingerDepth,
                            0,
                            1,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, fingerDepth: val }))
                          )}
                          {renderSliderRow(
                            'Finger Root Hide (Thickness)',
                            ext.fingerRootSink,
                            0,
                            1,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, fingerRootSink: val }))
                          )}
                          {renderSliderRow(
                            'Thumb Length',
                            ext.thumbLength,
                            0.6,
                            1.5,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, thumbLength: val })),
                            '×'
                          )}
                          {renderSliderRow(
                            'Thumb Base Thickness',
                            ext.thumbBaseThickness,
                            0.55,
                            1.65,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, thumbBaseThickness: val })),
                            '×'
                          )}
                          {renderSliderRow(
                            'Thumb Depth (Lengthwise)',
                            ext.thumbDepth,
                            0,
                            1,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, thumbDepth: val }))
                          )}
                          {renderSliderRow(
                            'Thumb Root Hide (Thickness)',
                            ext.thumbRootSink,
                            0,
                            1,
                            0.05,
                            (val) => updateDoc((d) => ({ ...d, thumbRootSink: val }))
                          )}
                        </div>
                        <div className="pt-2 border-t border-[#365B43]/40 space-y-2">
                          {renderSliderRow(
                            'Hand Grip (Open ↔ Close)',
                            ext.handGrip,
                            0,
                            1,
                            0.02,
                            (val) => updateDoc((d) => ({ ...d, handGrip: val }))
                          )}
                          <div className="grid grid-cols-4 gap-1">
                            {HAND_GRIP_PRESETS.map((preset) => {
                              const active = Math.abs(ext.handGrip - preset.value) < 0.04;
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() =>
                                    updateDoc((d) => ({ ...d, handGrip: preset.value }), true)
                                  }
                                  className={`py-1 px-1.5 rounded-lg text-[10px] font-extrabold border transition-colors ${
                                    active
                                      ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                      : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                          </div>
                          {onTogglePreviewHeldObject && (
                            <button
                              type="button"
                              onClick={onTogglePreviewHeldObject}
                              className={`w-full py-1.5 px-2.5 rounded-xl text-[11px] font-extrabold border-2 flex items-center justify-center gap-1.5 transition-colors ${
                                previewHeldObject
                                  ? 'bg-[#2BB673] text-white border-[#264733]'
                                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-[#1D8A52] dark:text-[#F3C454] hover:border-[#F3C454]'
                              }`}
                            >
                              <Hand size={13} />
                              <span>
                                {previewHeldObject
                                  ? 'Hide Object in Hand Preview'
                                  : 'Preview Object in Hand'}
                              </span>
                            </button>
                          )}
                        </div>
                      </>
                    )}
                    {doc.handStyle === 'birdWing' && (
                      <div className="space-y-2 pt-2 border-t border-[#365B43]/40">
                        {renderColorRow('Wing Tip Color', ext.wingTipColor, (hex) =>
                          updateDoc((d) => ({ ...d, wingTipColor: hex }))
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            updateDoc((d) => ({ ...d, wingTipColor: d.lowerArm.color }), true)
                          }
                          className="w-full py-1 px-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-[10px] font-extrabold text-[#1D8A52] dark:text-[#F3C454] hover:border-[#F3C454] transition-colors"
                        >
                          Match Wing Arm Color
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Feet */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <div className="text-xs font-extrabold">Feet / Hoofs / Paws</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {FOOT_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateDoc((d) => ({ ...d, footStyle: opt.id }), true)}
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border ${
                            doc.footStyle === opt.id
                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {renderSliderRow(
                      'Foot Size',
                      doc.footScale,
                      0.7,
                      1.6,
                      0.05,
                      (val) => updateDoc((d) => ({ ...d, footScale: val })),
                      '×'
                    )}
                    {renderColorRow(
                      doc.footStyle === 'biped'
                        ? 'Foot / Shoe Color'
                        : doc.footStyle === 'paw'
                          ? 'Paw Toe Tip Color'
                          : 'Claw / Hoof Tip Color',
                      doc.extremityTipColor,
                      (hex) => updateDoc((d) => ({ ...d, extremityTipColor: hex }))
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        updateDoc((d) => ({ ...d, extremityTipColor: d.lowerLeg.color }), true)
                      }
                      className="w-full py-1 px-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-[10px] font-extrabold text-[#1D8A52] dark:text-[#F3C454] hover:border-[#F3C454] transition-colors"
                    >
                      Match Lower Leg Color
                    </button>
                  </div>

                  {/* Extra Arms Pair */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <label className="flex items-center justify-between text-xs font-extrabold">
                      <span>Extra Arm Pair (4-Armed)</span>
                      <input
                        type="checkbox"
                        checked={doc.extraArmsEnabled}
                        onChange={(e) =>
                          updateDoc((d) => ({ ...d, extraArmsEnabled: e.target.checked }), true)
                        }
                        className="accent-[#2BB673]"
                      />
                    </label>
                    {doc.extraArmsEnabled && (
                      <>
                        {renderSliderRow(
                          'Vertical Offset',
                          doc.extraArmHeightOffset,
                          -0.28,
                          -0.05,
                          0.01,
                          (val) => updateDoc((d) => ({ ...d, extraArmHeightOffset: val })),
                          'm'
                        )}
                        {renderSliderRow(
                          'Extra Arm Length',
                          doc.extraArmProfile.length,
                          0.2,
                          0.75,
                          0.02,
                          (val) =>
                            updateDoc((d) => ({
                              ...d,
                              extraArmProfile: { ...d.extraArmProfile, length: val },
                            })),
                          'm'
                        )}
                        {renderColorRow('Extra Arm Color', doc.extraArmProfile.color, (hex) =>
                          updateDoc((d) => ({
                            ...d,
                            extraArmProfile: { ...d.extraArmProfile, color: hex },
                          }))
                        )}
                      </>
                    )}
                  </div>

                  {/* Extra Legs Pair */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <label className="flex items-center justify-between text-xs font-extrabold">
                      <span>Extra Hind Leg Pair (4-Legged)</span>
                      <input
                        type="checkbox"
                        checked={doc.extraLegsEnabled}
                        onChange={(e) =>
                          updateDoc((d) => ({ ...d, extraLegsEnabled: e.target.checked }), true)
                        }
                        className="accent-[#2BB673]"
                      />
                    </label>
                    {doc.extraLegsEnabled && (
                      <>
                        {renderSliderRow(
                          'Hind Stance Offset',
                          doc.extraLegRearOffset,
                          0.16,
                          0.48,
                          0.01,
                          (val) => updateDoc((d) => ({ ...d, extraLegRearOffset: val })),
                          'm'
                        )}
                        {renderColorRow('Extra Leg Color', doc.extraLegProfile.color, (hex) =>
                          updateDoc((d) => ({
                            ...d,
                            extraLegProfile: { ...d.extraLegProfile, color: hex },
                          }))
                        )}
                      </>
                    )}
                  </div>
                </>
);
