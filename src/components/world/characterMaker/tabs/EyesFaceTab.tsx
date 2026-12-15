import type { CharacterMakerDoc } from '../../../../types/maker';
import React from 'react';
import {
  Eye,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  BEAK_PRESET_OPTIONS,
  createDefaultMouthRecessConfig,
  createDefaultMouthTeethConfig,
  createDefaultMouthTongueConfig,
  getBeakPresetDefaults,
  resolveCharacterExtras,
} from '../../../../three/characterMakerBuilder';
import type {
  CharacterBeakStyle,
  CharacterEyebrowSculptConfig,
  CharacterEyebrowSideConfig,
  CharacterEyeSculptConfig,
  CharacterEyeSideConfig,
  CharacterMouthRecessConfig,
  CharacterMouthSculptConfig,
  CharacterMouthSideConfig,
  CharacterMouthTeethArchMode,
  CharacterMouthTeethConfig,
  CharacterMouthTeethMode,
  CharacterMouthTeethRowConfig,
  CharacterMouthTongueConfig,
  CharacterMouthTongueStyle,
  CharacterVoiceProfile,
  GibberishVoiceArchetype,
  GibberishVoiceMood,
} from '../../../../types/maker';
import type { ResolvedCharacterExtras } from '../../../../three/characterMakerBuilder';
import { AudioEngine } from '../../../../utils/audio/audio';
import {
  inferLineMood,
  inferVoiceArchetype,
  VOICE_ARCHETYPE_SPECS,
  VOICE_MOOD_LABELS,
} from '../../../../utils/audio/gibberishSpeech';
import { PUPIL_OPTIONS, BROW_EXPR_OPTIONS, MOUTH_OPTIONS, NOSE_OPTIONS, NOSTRIL_STYLE_OPTIONS, TEETH_OPTIONS } from '../constants';
import { isOpenMouthStyle } from '../helpers';
import {
  DetailTextureControls,
  renderSideSelector,
  type ColorRowRenderer,
  type DocUpdater,
  type SliderRowRenderer,
} from '../uiControls';

export interface EyesFaceTabProps {
  doc: CharacterMakerDoc;
  ext: ResolvedCharacterExtras;
  updateDoc: DocUpdater;
  renderSliderRow: SliderRowRenderer;
  renderColorRow: ColorRowRenderer;
  renderBrowRidgeToolSection: () => React.ReactNode;
  eyeEditSide: 'both' | 'left' | 'right';
  setEyeEditSide: React.Dispatch<React.SetStateAction<'both' | 'left' | 'right'>>;
  eyebrowEditSide: 'both' | 'left' | 'right';
  setEyebrowEditSide: React.Dispatch<React.SetStateAction<'both' | 'left' | 'right'>>;
  mouthEditSide: 'both' | 'left' | 'right';
  setMouthEditSide: React.Dispatch<React.SetStateAction<'both' | 'left' | 'right'>>;
  triggerManualBlink: () => void;
}

export const EyesFaceTab: React.FC<EyesFaceTabProps> = ({
  doc,
  ext,
  updateDoc,
  renderSliderRow,
  renderColorRow,
  renderBrowRidgeToolSection,
  eyeEditSide,
  setEyeEditSide,
  eyebrowEditSide,
  setEyebrowEditSide,
  mouthEditSide,
  setMouthEditSide,
  triggerManualBlink,
}) => {
                const eyeCfg = ext.eyeSideConfig;
                const activeEyeSide = eyeEditSide === 'right' ? eyeCfg.right : eyeCfg.left;
                const browCfg = ext.eyebrowSideConfig;
                const activeBrowSide = eyebrowEditSide === 'right' ? browCfg.right : browCfg.left;
                const mouthCfg = ext.mouthSideConfig;
                const activeMouthSide = mouthEditSide === 'right' ? mouthCfg.right : mouthCfg.left;
                const [mouthRecessSubTab, setMouthRecessSubTab] = React.useState<'cavity' | 'tongue' | 'teeth'>('cavity');
                const [teethRowTarget, setTeethRowTarget] = React.useState<'upper' | 'lower' | 'both'>('upper');
                const [isTestingSpeech, setIsTestingSpeech] = React.useState(false);
                const [testPhrase, setTestPhrase] = React.useState(
                  'Hello there! Ready for a grand adventure?'
                );
                React.useEffect(() => {
                  return () => {
                    AudioEngine.stopVoice('characterMaker_preview');
                  };
                }, []);
                const voiceProfile: CharacterVoiceProfile = doc.voiceProfile ?? {};
                const patchVoiceProfile = (patch: Partial<CharacterVoiceProfile>) => {
                  updateDoc(
                    (d) => ({
                      ...d,
                      voiceProfile: {
                        ...(d.voiceProfile ?? {}),
                        ...patch,
                      },
                    }),
                    true
                  );
                };
                const resolvedArchetype = inferVoiceArchetype({
                  presetId: doc.presetId,
                  characterVoice: voiceProfile,
                });
                const resolvedMood = inferLineMood(
                  testPhrase,
                  undefined,
                  undefined,
                  voiceProfile.mood
                );
                const handleTriggerSpeechTest = (phraseOverride?: string) => {
                  const lineToSpeak = (phraseOverride ?? testPhrase).trim() || 'Hello there!';
                  if (!phraseOverride && isTestingSpeech) {
                    AudioEngine.stopVoice('characterMaker_preview');
                    setIsTestingSpeech(false);
                    return;
                  }
                  if (phraseOverride) {
                    setTestPhrase(phraseOverride);
                  }
                  AudioEngine.unlock();
                  setIsTestingSpeech(true);
                  AudioEngine.playGibberishSpeech(
                    lineToSpeak,
                    {
                      presetId: doc.presetId,
                      characterVoice: voiceProfile,
                    },
                    {
                      ownerKey: 'characterMaker_preview',
                      volume: 0.95,
                      onEnded: () => setIsTestingSpeech(false),
                    }
                  );
                };
                const recessCfg = ext.mouthRecess;
                const tongueCfg: CharacterMouthTongueConfig = {
                  ...createDefaultMouthTongueConfig(),
                  ...(recessCfg.tongue ?? {}),
                };
                const teethCfg: CharacterMouthTeethConfig = {
                  ...createDefaultMouthTeethConfig(),
                  ...(recessCfg.teeth ?? {}),
                };
                const patchMouthRecess = (
                  patch: Partial<CharacterMouthRecessConfig>,
                  immediate = false
                ) => {
                  updateDoc(
                    (d) => {
                      const prevRecess = d.mouthRecess ?? recessCfg;
                      return {
                        ...d,
                        mouthRecess: {
                          ...createDefaultMouthRecessConfig(),
                          ...prevRecess,
                          ...patch,
                          tongue: {
                            ...createDefaultMouthTongueConfig(),
                            ...(prevRecess.tongue ?? {}),
                            ...(patch.tongue ?? {}),
                          },
                          teeth: {
                            ...createDefaultMouthTeethConfig(),
                            ...(prevRecess.teeth ?? {}),
                            ...(patch.teeth ?? {}),
                          },
                          enabled: patch.enabled ?? true,
                        },
                      };
                    },
                    immediate
                  );
                };
                const patchTongue = (
                  patch: Partial<CharacterMouthTongueConfig>,
                  immediate = false
                ) => {
                  patchMouthRecess(
                    {
                      tongue: {
                        ...tongueCfg,
                        ...patch,
                      },
                    },
                    immediate
                  );
                };
                const patchTeeth = (
                  patch: Partial<CharacterMouthTeethConfig>,
                  immediate = false
                ) => {
                  patchMouthRecess(
                    {
                      teeth: {
                        ...teethCfg,
                        ...patch,
                      },
                    },
                    immediate
                  );
                };

                const syncEyeFlatFields = (s: CharacterEyeSideConfig) => ({
                  eyeFlatness: s.flatness,
                  eyeSize: s.size,
                  eyeAspectX: s.aspectX,
                  eyeAspectY: s.aspectY,
                  eyeSpacing: s.spacing,
                  eyeHeight: s.height,
                  eyeDepthOffset: s.depthOffset,
                  pupilStyle: s.pupilStyle,
                  pupilSize: s.pupilSize,
                  pupilOffsetX: s.pupilOffsetX ?? 0,
                  pupilOffsetY: s.pupilOffsetY ?? 0,
                  irisColor: s.irisColor,
                  scleraColor: s.scleraColor,
                  eyelidEnabled: s.eyelidEnabled,
                  eyelidRestHeight: s.eyelidRestHeight,
                  eyelidTiltDeg: s.eyelidTiltDeg ?? 0,
                  eyelidLowerEnabled: s.eyelidLowerEnabled,
                  eyelidColor: s.eyelidColor,
                });

                const patchEyeConfig = (patch: Partial<CharacterEyeSculptConfig>, record = false) =>
                  updateDoc(
                    (d) => {
                      const prev = resolveCharacterExtras(d).eyeSideConfig;
                      const next: CharacterEyeSculptConfig = { ...prev, ...patch };
                      if (patch.mirrorSides === true) {
                        const source = eyeEditSide === 'right' ? prev.right : prev.left;
                        next.left = { ...source };
                        next.right = { ...source };
                        return { ...d, ...syncEyeFlatFields(source), eyeSideConfig: next };
                      }
                      return { ...d, eyeSideConfig: next };
                    },
                    record
                  );

                const patchEyeSide = (patch: Partial<CharacterEyeSideConfig>, record = false) =>
                  updateDoc(
                    (d) => {
                      const prev = resolveCharacterExtras(d).eyeSideConfig;
                      if (eyeEditSide === 'both') {
                        const nextSide = { ...prev.left, ...patch };
                        return {
                          ...d,
                          ...syncEyeFlatFields(nextSide),
                          eyeSideConfig: {
                            mirrorSides: true,
                            left: nextSide,
                            right: { ...nextSide },
                          },
                        };
                      }
                      if (eyeEditSide === 'left') {
                        return {
                          ...d,
                          eyeSideConfig: {
                            ...prev,
                            mirrorSides: false,
                            left: { ...prev.left, ...patch },
                          },
                        };
                      }
                      return {
                        ...d,
                        eyeSideConfig: {
                          ...prev,
                          mirrorSides: false,
                          right: { ...prev.right, ...patch },
                        },
                      };
                    },
                    record
                  );

                const syncBrowFlatFields = (s: CharacterEyebrowSideConfig) => ({
                  eyebrowExpression: s.expression,
                  eyebrowSpacing: s.spacing,
                  eyebrowHeight: s.height,
                  eyebrowTiltDeg: s.tiltDeg,
                  eyebrowArch: s.arch,
                  eyebrowThickness: s.thickness,
                  eyebrowWidth: s.width,
                  eyebrowColor: s.color,
                });

                const patchBrowConfig = (patch: Partial<CharacterEyebrowSculptConfig>, record = false) =>
                  updateDoc(
                    (d) => {
                      const prev = resolveCharacterExtras(d).eyebrowSideConfig;
                      const next: CharacterEyebrowSculptConfig = { ...prev, ...patch };
                      if (patch.mirrorSides === true) {
                        const source = eyebrowEditSide === 'right' ? prev.right : prev.left;
                        next.left = { ...source };
                        next.right = { ...source };
                        return { ...d, ...syncBrowFlatFields(source), eyebrowSideConfig: next };
                      }
                      return { ...d, eyebrowSideConfig: next };
                    },
                    record
                  );

                const patchBrowSide = (patch: Partial<CharacterEyebrowSideConfig>, record = false) =>
                  updateDoc(
                    (d) => {
                      const prev = resolveCharacterExtras(d).eyebrowSideConfig;
                      if (eyebrowEditSide === 'both') {
                        const nextSide = { ...prev.left, ...patch };
                        return {
                          ...d,
                          ...syncBrowFlatFields(nextSide),
                          eyebrowSideConfig: {
                            mirrorSides: true,
                            left: nextSide,
                            right: { ...nextSide },
                          },
                        };
                      }
                      if (eyebrowEditSide === 'left') {
                        return {
                          ...d,
                          eyebrowSideConfig: {
                            ...prev,
                            mirrorSides: false,
                            left: { ...prev.left, ...patch },
                          },
                        };
                      }
                      return {
                        ...d,
                        eyebrowSideConfig: {
                          ...prev,
                          mirrorSides: false,
                          right: { ...prev.right, ...patch },
                        },
                      };
                    },
                    record
                  );

                const syncMouthFlatFields = (s: CharacterMouthSideConfig) => ({
                  mouthSize: s.size,
                  mouthWidthScale: s.widthScale,
                  mouthOpenAmount: s.openAmount,
                  mouthOffsetY: s.offsetY,
                  mouthOffsetZ: s.offsetZ,
                  mouthTiltDeg: s.tiltDeg,
                  mouthColor: s.color,
                });

                const patchMouthConfig = (patch: Partial<CharacterMouthSculptConfig>, record = false) =>
                  updateDoc(
                    (d) => {
                      const prev = resolveCharacterExtras(d).mouthSideConfig;
                      const next: CharacterMouthSculptConfig = { ...prev, ...patch };
                      if (patch.mirrorSides === true) {
                        const source = mouthEditSide === 'right' ? prev.right : prev.left;
                        next.left = { ...source };
                        next.right = { ...source };
                        return { ...d, ...syncMouthFlatFields(source), mouthSideConfig: next };
                      }
                      return { ...d, mouthSideConfig: next };
                    },
                    record
                  );

                const patchMouthSide = (patch: Partial<CharacterMouthSideConfig>, record = false) =>
                  updateDoc(
                    (d) => {
                      const prev = resolveCharacterExtras(d).mouthSideConfig;
                      if (mouthEditSide === 'both') {
                        const nextSide = { ...prev.left, ...patch };
                        return {
                          ...d,
                          ...syncMouthFlatFields(nextSide),
                          mouthSideConfig: {
                            mirrorSides: true,
                            left: nextSide,
                            right: { ...nextSide },
                          },
                        };
                      }
                      if (mouthEditSide === 'left') {
                        return {
                          ...d,
                          mouthSideConfig: {
                            ...prev,
                            mirrorSides: false,
                            left: { ...prev.left, ...patch },
                          },
                        };
                      }
                      return {
                        ...d,
                        mouthSideConfig: {
                          ...prev,
                          mirrorSides: false,
                          right: { ...prev.right, ...patch },
                        },
                      };
                    },
                    record
                  );


                return (
                <>
                  {/* Eyes Shape (Disc <-> Full Sphere), Count & Pupils */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold">Eye Count</span>
                      <div className="flex gap-1">
                        {([1, 2, 3, 4, 6] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => updateDoc((d) => ({ ...d, eyeCount: cnt }), true)}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold ${
                              doc.eyeCount === cnt
                                ? 'bg-[#F3C454] border border-[#2F503B] text-[#171C18]'
                                : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                    </div>

                    {renderSideSelector({
                      title: 'Eye Side Controls',
                      mirrorSides: eyeCfg.mirrorSides,
                      onToggleMirror: (checked) => {
                        if (checked) setEyeEditSide('both');
                        else if (eyeEditSide === 'both') setEyeEditSide('left');
                        patchEyeConfig({ mirrorSides: checked }, true);
                      },
                      editSide: eyeEditSide,
                      onChangeSide: (side) => {
                        setEyeEditSide(side);
                        if (side === 'both' && !eyeCfg.mirrorSides) {
                          patchEyeConfig({ mirrorSides: true }, true);
                        }
                      },
                      sideEnabled: activeEyeSide.enabled,
                      onToggleEnabled: (enabled) => patchEyeSide({ enabled }, true),
                    })}

                    {renderSliderRow(
                      'Eye Shape (Flat Disc ↔ Full Sphere)',
                      activeEyeSide.flatness,
                      0.14,
                      1.0,
                      0.02,
                      (val) => patchEyeSide({ flatness: val })
                    )}
                    {renderSliderRow(
                      'Eye Size',
                      activeEyeSide.size,
                      0.024,
                      0.095,
                      0.002,
                      (val) => patchEyeSide({ size: val })
                    )}
                    {renderSliderRow(
                      'Eye Width Ratio',
                      activeEyeSide.aspectX,
                      0.65,
                      1.5,
                      0.05,
                      (val) => patchEyeSide({ aspectX: val })
                    )}
                    {renderSliderRow(
                      'Eye Height Ratio',
                      activeEyeSide.aspectY,
                      0.65,
                      1.5,
                      0.05,
                      (val) => patchEyeSide({ aspectY: val })
                    )}
                    {doc.eyeCount > 1 &&
                      renderSliderRow(
                        'Eye Spacing',
                        activeEyeSide.spacing,
                        0.005,
                        0.15,
                        0.002,
                        (val) => patchEyeSide({ spacing: val })
                      )}
                    {renderSliderRow(
                      'Vertical Eye Placement',
                      activeEyeSide.height,
                      -0.08,
                      0.24,
                      0.004,
                      (val) => patchEyeSide({ height: val })
                    )}
                    {renderSliderRow(
                      'Eye Depth (Set In ↔ Out)',
                      activeEyeSide.depthOffset,
                      -0.1,
                      0.06,
                      0.001,
                      (val) => patchEyeSide({ depthOffset: val }),
                      'm'
                    )}

                    <div className="grid grid-cols-3 gap-1">
                      {PUPIL_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => patchEyeSide({ pupilStyle: opt.id }, true)}
                          className={`py-1 px-1.5 rounded-xl text-[10px] font-bold border ${
                            activeEyeSide.pupilStyle === opt.id
                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {renderSliderRow(
                      'Pupil Size',
                      activeEyeSide.pupilSize,
                      0.15,
                      0.90,
                      0.02,
                      (val) => patchEyeSide({ pupilSize: val })
                    )}
                    <div className="p-2.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10.5px] font-extrabold text-[#3C5C47] dark:text-[#CBE0D2]">
                          Pupil Position (Drag Anywhere Inside Eye)
                        </span>
                        {((activeEyeSide.pupilOffsetX ?? 0) !== 0 ||
                          (activeEyeSide.pupilOffsetY ?? 0) !== 0) && (
                          <button
                            type="button"
                            onClick={() => patchEyeSide({ pupilOffsetX: 0, pupilOffsetY: 0 }, true)}
                            className="px-2 py-0.5 rounded-lg bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43] text-[10px] font-bold hover:border-[#F3C454]"
                          >
                            Center
                          </button>
                        )}
                      </div>
                      {(() => {
                        const curX = Math.max(-1.35, Math.min(1.35, activeEyeSide.pupilOffsetX ?? 0));
                        const curY = Math.max(-1.35, Math.min(1.35, activeEyeSide.pupilOffsetY ?? 0));
                        const updateFromPointer = (
                          e: React.PointerEvent<SVGSVGElement>,
                          record: boolean
                        ) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          if (rect.width <= 0 || rect.height <= 0) return;
                          const nx = ((e.clientX - rect.left) / rect.width) * 3.0 - 1.5;
                          const ny = -(((e.clientY - rect.top) / rect.height) * 3.0 - 1.5);
                          const len = Math.hypot(nx, ny);
                          const maxR = 1.35;
                          const clampedX = len > maxR ? (nx / len) * maxR : nx;
                          const clampedY = len > maxR ? (ny / len) * maxR : ny;
                          patchEyeSide(
                            {
                              pupilOffsetX: Math.round(clampedX * 50) / 50,
                              pupilOffsetY: Math.round(clampedY * 50) / 50,
                            },
                            record
                          );
                        };
                        const irisR = Math.max(0.16, Math.min(0.46, activeEyeSide.pupilSize * 0.48));
                        const pupilR = irisR * 0.58;
                        return (
                          <div className="flex items-center gap-3">
                            <svg
                              viewBox="-1.5 -1.5 3.0 3.0"
                              className="w-24 h-24 shrink-0 cursor-crosshair touch-none select-none rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border border-[#365B43]"
                              onPointerDown={(e) => {
                                e.currentTarget.setPointerCapture(e.pointerId);
                                updateFromPointer(e, false);
                              }}
                              onPointerMove={(e) => {
                                if (e.buttons === 0 && !e.currentTarget.hasPointerCapture(e.pointerId)) {
                                  return;
                                }
                                updateFromPointer(e, false);
                              }}
                              onPointerUp={(e) => {
                                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                                  e.currentTarget.releasePointerCapture(e.pointerId);
                                }
                                updateFromPointer(e, true);
                              }}
                            >
                              <circle
                                cx="0"
                                cy="0"
                                r="1.3"
                                fill={activeEyeSide.scleraColor || '#F8F6F0'}
                                stroke="#365B43"
                                strokeWidth="0.06"
                              />
                              <line x1="-1.25" y1="0" x2="1.25" y2="0" stroke="#365B43" strokeOpacity="0.25" strokeWidth="0.03" />
                              <line x1="0" y1="-1.25" x2="0" y2="1.25" stroke="#365B43" strokeOpacity="0.25" strokeWidth="0.03" />
                              <circle
                                cx={curX * 0.72}
                                cy={-curY * 0.72}
                                r={irisR}
                                fill={activeEyeSide.irisColor || '#4E342E'}
                              />
                              <circle
                                cx={curX * 0.72}
                                cy={-curY * 0.72}
                                r={pupilR}
                                fill="#0D0D10"
                              />
                              <circle
                                cx={curX * 0.72 + irisR * 0.34}
                                cy={-curY * 0.72 - irisR * 0.34}
                                r={Math.max(0.05, irisR * 0.22)}
                                fill="#FFFFFF"
                              />
                            </svg>
                            <div className="flex-1 min-w-0 space-y-1.5">
                              {renderSliderRow(
                                eyeEditSide === 'both'
                                  ? 'Horizontal (In ↔ Out)'
                                  : 'Horizontal (In ↔ Out)',
                                activeEyeSide.pupilOffsetX ?? 0,
                                -1.35,
                                1.35,
                                0.02,
                                (val) => patchEyeSide({ pupilOffsetX: val })
                              )}
                              {renderSliderRow(
                                'Vertical (Down ↔ Up)',
                                activeEyeSide.pupilOffsetY ?? 0,
                                -1.35,
                                1.35,
                                0.02,
                                (val) => patchEyeSide({ pupilOffsetY: val })
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                    {renderColorRow('Iris Color', activeEyeSide.irisColor, (hex) =>
                      patchEyeSide({ irisColor: hex })
                    )}
                    {renderColorRow('Sclera Color', activeEyeSide.scleraColor, (hex) =>
                      patchEyeSide({ scleraColor: hex })
                    )}
                  </div>

                  {/* Eyelids (Rest Height from Barely Over Eye to Sleepy to Closed + Rotation + Blink) */}
                  <div className="p-3 rounded-2xl border-2 border-[#2BB673]/70 bg-[#2BB673]/10 dark:bg-[#13261B] space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-2 text-xs font-extrabold text-[#166E43] dark:text-[#6EE7B7]">
                        <input
                          type="checkbox"
                          checked={activeEyeSide.eyelidEnabled}
                          onChange={(e) => patchEyeSide({ eyelidEnabled: e.target.checked }, true)}
                          className="accent-[#2BB673]"
                        />
                        <span>
                          Eyelids &amp; Blink
                          {eyeEditSide !== 'both' ? ` (${eyeEditSide === 'left' ? 'Left' : 'Right'})` : ''}
                        </span>
                      </label>
                      {activeEyeSide.eyelidEnabled && (
                        <button
                          type="button"
                          onClick={triggerManualBlink}
                          className="px-2.5 py-1 rounded-lg bg-[#2BB673] border border-[#2F503B] text-[#0D1A12] text-[11px] font-extrabold"
                        >
                          Test Blink
                        </button>
                      )}
                    </div>
                    {activeEyeSide.eyelidEnabled && (
                      <>
                        {renderSliderRow(
                          'Eyelid Rest Height (Wide ↔ Sleepy ↔ Shut)',
                          activeEyeSide.eyelidRestHeight,
                          0.0,
                          1.0,
                          0.02,
                          (val) => patchEyeSide({ eyelidRestHeight: val })
                        )}
                        <div className="space-y-1">
                          {renderSliderRow(
                            'Eyelid Rotate / Tilt (Angry ↔ Gentle)',
                            activeEyeSide.eyelidTiltDeg ?? 0,
                            -45,
                            45,
                            1,
                            (val) => patchEyeSide({ eyelidTiltDeg: val }),
                            '°'
                          )}
                          {(activeEyeSide.eyelidTiltDeg ?? 0) !== 0 && (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => patchEyeSide({ eyelidTiltDeg: 0 }, true)}
                                className="px-2 py-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[10px] font-bold text-[#3C5C47] dark:text-[#CBE0D2] hover:border-[#F3C454]"
                              >
                                Level Eyelids (0°)
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between text-xs font-bold">
                          <label className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={activeEyeSide.eyelidLowerEnabled}
                              onChange={(e) =>
                                patchEyeSide({ eyelidLowerEnabled: e.target.checked }, true)
                              }
                              className="accent-[#20B46A]"
                            />
                            <span>Lower Rim</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={doc.autoBlink}
                              onChange={(e) =>
                                updateDoc((d) => ({ ...d, autoBlink: e.target.checked }), true)
                              }
                              className="accent-[#20B46A]"
                            />
                            <span>Auto Blink</span>
                          </label>
                        </div>
                        {renderColorRow('Eyelid Color', activeEyeSide.eyelidColor, (hex) =>
                          patchEyeSide({ eyelidColor: hex })
                        )}
                      </>
                    )}
                  </div>

                  {/* Sculpted Facial Planes & Recesses (Lower Face Shape, Eye Sockets, Cheek Valley, Mouth Dimension) */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-extrabold">Face Sculpt (Lower Shape, Sockets &amp; Cheeks)</div>
                        <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3]">
                          Whole-head lower width &amp; curved-rect flow, orbital sockets &amp; soft cheek valleys
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateDoc(
                            (d) => ({
                              ...d,
                              faceLowerWidth: d.humanoidStyle === 'stylized' ? 0.14 : 0,
                              faceLowerSquareness: d.humanoidStyle === 'stylized' ? 0.62 : 0,
                              faceChinFlatten: d.humanoidStyle === 'stylized' ? 0.92 : 0,
                              faceEyeSocketDepth: 0.56,
                              faceCheekRecessDepth: 0.52,
                              faceCheekFullness: 0.54,
                              faceMouthDimension: 0.58,
                              faceBrowSoftness: 0.44,
                            }),
                            true
                          )
                        }
                        className="px-2 py-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[10px] font-bold hover:border-[#F3C454]"
                      >
                        Reset
                      </button>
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
                    {renderSliderRow(
                      'Eye Socket Depth (Flush ↔ Sunken)',
                      doc.faceEyeSocketDepth ?? 0,
                      0,
                      1.25,
                      0.03,
                      (val) => updateDoc((d) => ({ ...d, faceEyeSocketDepth: val }))
                    )}
                    {renderSliderRow(
                      'Cheek / Nasolabial Recess (Flat ↔ Soft)',
                      doc.faceCheekRecessDepth ?? 0,
                      0,
                      1.25,
                      0.03,
                      (val) => updateDoc((d) => ({ ...d, faceCheekRecessDepth: val }))
                    )}
                    {renderSliderRow(
                      'Cheekbone Fullness (Soft ↔ Proud)',
                      doc.faceCheekFullness ?? 0,
                      0,
                      1.25,
                      0.03,
                      (val) => updateDoc((d) => ({ ...d, faceCheekFullness: val }))
                    )}
                    {renderSliderRow(
                      'Mouth & Chin Dimension',
                      doc.faceMouthDimension ?? 0,
                      0,
                      1.25,
                      0.03,
                      (val) => updateDoc((d) => ({ ...d, faceMouthDimension: val }))
                    )}
                    {renderSliderRow(
                      'Soft Brow Plane',
                      doc.faceBrowSoftness ?? 0,
                      0,
                      1.25,
                      0.03,
                      (val) => updateDoc((d) => ({ ...d, faceBrowSoftness: val }))
                    )}
                  </div>

                  {/* Lower-Head Organic Cheek Puffs */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-xs font-extrabold">Organic Cheek Puffs</div>
                        <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3]">
                          Soft paired lower-head cheek puffs (hidden at 0)
                        </div>
                      </div>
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
                          'Cheek Horizontal Position (In ↔ Out)',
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

                  {/* Sculpted Brow Ridges */}
                  {renderBrowRidgeToolSection()}

                  {/* Eyebrows */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <label className="flex items-center justify-between text-xs font-extrabold">
                      <span>Adjustable Eyebrows</span>
                      <input
                        type="checkbox"
                        checked={doc.eyebrowEnabled}
                        onChange={(e) =>
                          updateDoc((d) => ({ ...d, eyebrowEnabled: e.target.checked }), true)
                        }
                        className="accent-[#2BB673]"
                      />
                    </label>
                    {doc.eyebrowEnabled && (
                      <>
                        {renderSideSelector({
                          title: 'Eyebrow Side Controls',
                          mirrorSides: browCfg.mirrorSides,
                          onToggleMirror: (checked) => {
                            if (checked) setEyebrowEditSide('both');
                            else if (eyebrowEditSide === 'both') setEyebrowEditSide('left');
                            patchBrowConfig({ mirrorSides: checked }, true);
                          },
                          editSide: eyebrowEditSide,
                          onChangeSide: (side) => {
                            setEyebrowEditSide(side);
                            if (side === 'both' && !browCfg.mirrorSides) {
                              patchBrowConfig({ mirrorSides: true }, true);
                            }
                          },
                          sideEnabled: activeBrowSide.enabled,
                          onToggleEnabled: (enabled) => patchBrowSide({ enabled }, true),
                        })}

                        <div className="flex flex-wrap gap-1">
                          {BROW_EXPR_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => patchBrowSide({ expression: opt.id }, true)}
                              className={`px-2 py-1 rounded-xl text-[10px] font-bold border ${
                                activeBrowSide.expression === opt.id
                                  ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        {doc.eyeCount > 1 &&
                          renderSliderRow(
                            'Brow Spacing (Closer ↔ Wider)',
                            activeBrowSide.spacing,
                            0.02,
                            0.17,
                            0.004,
                            (val) => patchBrowSide({ spacing: val }),
                            'm'
                          )}
                        {renderSliderRow(
                          'Brow Height',
                          activeBrowSide.height,
                          -0.01,
                          0.065,
                          0.002,
                          (val) => patchBrowSide({ height: val })
                        )}
                        {renderSliderRow(
                          'Brow Tilt (Fierce ↔ Worried)',
                          activeBrowSide.tiltDeg,
                          -35,
                          35,
                          1,
                          (val) => patchBrowSide({ tiltDeg: val }),
                          '°'
                        )}
                        {renderSliderRow(
                          'Brow Arch Curve',
                          activeBrowSide.arch,
                          -0.2,
                          1.2,
                          0.05,
                          (val) => patchBrowSide({ arch: val })
                        )}
                        {renderSliderRow(
                          'Brow Thickness',
                          activeBrowSide.thickness,
                          0.006,
                          0.026,
                          0.001,
                          (val) => patchBrowSide({ thickness: val })
                        )}
                        {renderColorRow('Eyebrow Color', activeBrowSide.color, (hex) =>
                          patchBrowSide({ color: hex })
                        )}
                        <DetailTextureControls
                          doc={doc}
                          ext={ext}
                          detailKey="eyebrows"
                          title="Eyebrow Finish"
                          grainLabel="Brow Strand Texture"
                          updateDoc={updateDoc}
                          renderSliderRow={renderSliderRow}
                        />
                      </>
                    )}

                  </div>

                  {/* Beak Maker */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <div className="text-xs font-extrabold">Beak Maker</div>
                    <div className="grid grid-cols-2 gap-1">
                      {BEAK_PRESET_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateDoc((d) => {
                              const defs =
                                opt.id === 'none' ? {} : getBeakPresetDefaults(opt.id as CharacterBeakStyle);
                              return {
                                ...d,
                                beakStyle: opt.id,
                                ...defs,
                                mouthStyle: opt.id !== 'none' && d.mouthStyle === 'beak' ? 'none' : d.mouthStyle,
                              };
                            }, true)
                          }
                          className={`py-1 px-1.5 rounded-xl text-[10px] font-bold border truncate ${
                            ext.beakStyle === opt.id
                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {ext.beakStyle !== 'none' && (
                      <>
                        {renderSliderRow(
                          'Vertical Position (Down ↔ Up)',
                          ext.beakPosY,
                          -0.08,
                          0.08,
                          0.002,
                          (val) => updateDoc((d) => ({ ...d, beakPosY: val })),
                          'm'
                        )}
                        {renderSliderRow(
                          'Beak Angle (Down ↔ Up)',
                          ext.beakPitchDeg,
                          -40,
                          40,
                          1,
                          (val) => updateDoc((d) => ({ ...d, beakPitchDeg: val })),
                          '°'
                        )}
                        {renderSliderRow(
                          'Beak Length',
                          ext.beakLength,
                          0.03,
                          0.32,
                          0.005,
                          (val) => updateDoc((d) => ({ ...d, beakLength: val })),
                          'm'
                        )}
                        {renderSliderRow(
                          'Beak Width',
                          ext.beakWidth,
                          0.02,
                          0.18,
                          0.003,
                          (val) => updateDoc((d) => ({ ...d, beakWidth: val })),
                          'm'
                        )}
                        {renderSliderRow(
                          'Beak Height',
                          ext.beakHeight,
                          0.02,
                          0.16,
                          0.003,
                          (val) => updateDoc((d) => ({ ...d, beakHeight: val })),
                          'm'
                        )}
                        {renderSliderRow(
                          'Root Thickness (Top/Bottom)',
                          ext.beakRootThickness,
                          0.35,
                          2.2,
                          0.04,
                          (val) => updateDoc((d) => ({ ...d, beakRootThickness: val })),
                          '×'
                        )}
                        {renderSliderRow(
                          'Mid Thickness (Top/Bottom)',
                          ext.beakMidThickness,
                          0.35,
                          2.2,
                          0.04,
                          (val) => updateDoc((d) => ({ ...d, beakMidThickness: val })),
                          '×'
                        )}
                        {renderSliderRow(
                          'Tip Thickness (Top/Bottom)',
                          ext.beakTipThickness,
                          0.35,
                          2.2,
                          0.04,
                          (val) => updateDoc((d) => ({ ...d, beakTipThickness: val })),
                          '×'
                        )}
                        {renderSliderRow(
                          'Hook Curve (Full Root → Tip)',
                          ext.beakHook,
                          -0.35,
                          1.4,
                          0.04,
                          (val) => updateDoc((d) => ({ ...d, beakHook: val }))
                        )}
                        {renderSliderRow(
                          'Join Flatness (Curved ↔ Flat Bird Join)',
                          ext.beakJoinFlatness,
                          0.0,
                          1.0,
                          0.04,
                          (val) => updateDoc((d) => ({ ...d, beakJoinFlatness: val }))
                        )}
                        {renderSliderRow(
                          'Beak Openness',
                          ext.beakOpen,
                          0,
                          1.0,
                          0.02,
                          (val) => updateDoc((d) => ({ ...d, beakOpen: val }))
                        )}
                        <label className="flex items-center justify-between text-[11px] font-bold px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] cursor-pointer select-none">
                          <span>Open at Mouth Base Pivot</span>
                          <input
                            type="checkbox"
                            checked={ext.beakOpenAtBase}
                            onChange={(e) =>
                              updateDoc(
                                (d) => ({ ...d, beakOpenAtBase: e.target.checked }),
                                true
                              )
                            }
                            className="accent-[#2BB673]"
                          />
                        </label>
                        {renderColorRow('Upper Beak Color', ext.beakColor, (hex) =>
                          updateDoc((d) => ({ ...d, beakColor: hex }))
                        )}
                        {renderColorRow('Lower Beak / Pouch Color', ext.beakLowerColor, (hex) =>
                          updateDoc((d) => ({ ...d, beakLowerColor: hex }))
                        )}
                      </>
                    )}
                  </div>

                  {/* Shapeable Nose & Movable Muzzle Nostrils */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <div className="text-xs font-extrabold">Nose &amp; Muzzle Nostrils</div>
                    <div className="grid grid-cols-2 gap-1">
                      {NOSE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateDoc((d) => ({ ...d, noseStyle: opt.id }), true)}
                          className={`py-1 px-1.5 rounded-xl text-[10px] font-bold border truncate ${
                            ext.noseStyle === opt.id
                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {ext.noseStyle !== 'none' && (
                      <>
                        {renderSliderRow(
                          'Nose Size',
                          ext.noseSize,
                          0.01,
                          0.06,
                          0.002,
                          (val) => updateDoc((d) => ({ ...d, noseSize: val })),
                          'm'
                        )}
                        {renderSliderRow(
                          'Nose Width (X)',
                          ext.noseScaleX,
                          0.4,
                          2.0,
                          0.05,
                          (val) => updateDoc((d) => ({ ...d, noseScaleX: val }))
                        )}
                        {renderSliderRow(
                          'Nose Height (Y)',
                          ext.noseScaleY,
                          0.4,
                          2.0,
                          0.05,
                          (val) => updateDoc((d) => ({ ...d, noseScaleY: val }))
                        )}
                        {renderSliderRow(
                          'Nose Depth / Flatness (Z)',
                          ext.noseScaleZ,
                          0.2,
                          2.0,
                          0.05,
                          (val) => updateDoc((d) => ({ ...d, noseScaleZ: val }))
                        )}
                        <div className="space-y-1">
                          {Math.abs(ext.noseOffsetX) > 0.0005 && (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => updateDoc((d) => ({ ...d, noseOffsetX: 0 }), true)}
                                className="px-2 py-0.5 rounded-lg bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-[10px] font-bold hover:border-[#F3C454]"
                              >
                                Center Nose
                              </button>
                            </div>
                          )}
                          {renderSliderRow(
                            'Nose Left / Right (X)',
                            ext.noseOffsetX,
                            -0.06,
                            0.06,
                            0.002,
                            (val) => updateDoc((d) => ({ ...d, noseOffsetX: val })),
                            'm'
                          )}
                        </div>
                        {renderSliderRow(
                          'Nose Up / Down',
                          ext.noseOffsetY,
                          -0.06,
                          0.06,
                          0.002,
                          (val) => updateDoc((d) => ({ ...d, noseOffsetY: val })),
                          'm'
                        )}
                        {renderSliderRow(
                          'Nose Forward / Back',
                          ext.noseOffsetZ,
                          -0.04,
                          0.06,
                          0.002,
                          (val) => updateDoc((d) => ({ ...d, noseOffsetZ: val })),
                          'm'
                        )}
                        {renderColorRow('Nose Color', ext.noseColor, (hex) =>
                          updateDoc((d) => ({ ...d, noseColor: hex }))
                        )}
                        <DetailTextureControls
                          doc={doc}
                          ext={ext}
                          detailKey="nose"
                          title="Nose Texture & Finish"
                          grainLabel="Skin / Snout Grain"
                          updateDoc={updateDoc}
                          renderSliderRow={renderSliderRow}
                        />
                      </>
                    )}

                    <div className="pt-2 border-t border-[#365B43]/60 space-y-2.5">
                      <label className="flex items-center justify-between text-xs font-extrabold">
                        <span>Muzzle &amp; Snout Nostrils (Cow / Horse / Bull / Critter)</span>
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
                        <>
                          <div className="grid grid-cols-4 gap-1">
                            {NOSTRIL_STYLE_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateDoc((d) => ({ ...d, nostrilStyle: opt.id }), true)}
                                className={`py-1 px-1.5 rounded-xl text-[10px] font-bold border ${
                                  ext.nostrilStyle === opt.id
                                    ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                    : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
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
                            'Nostril Left / Right Spread',
                            ext.nostrilSideAngleDeg,
                            2,
                            98,
                            1,
                            (val) => updateDoc((d) => ({ ...d, nostrilSideAngleDeg: val })),
                            '°'
                          )}
                          {renderSliderRow(
                            'Nostril Up / Down',
                            ext.nostrilHeightOffset,
                            -0.04,
                            0.05,
                            0.002,
                            (val) => updateDoc((d) => ({ ...d, nostrilHeightOffset: val })),
                            'm'
                          )}
                          {renderSliderRow(
                            'Nostril Forward / Back',
                            ext.nostrilForwardOffset,
                            -0.06,
                            0.05,
                            0.002,
                            (val) => updateDoc((d) => ({ ...d, nostrilForwardOffset: val })),
                            'm'
                          )}
                          {renderSliderRow(
                            'Nostril In / Out Depth',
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
                        </>
                      )}
                    </div>
                  </div>

                  {/* 3D Sculpted Mouth Recess (CSG-Cut Hollow Cavity) */}
                  {ext.beakStyle === 'none' && (
                    <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-extrabold">3D Mouth Recess</div>
                          <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3]">
                            Crisp hollowed-out smiling semi-circle cavity
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            patchMouthRecess({ enabled: !recessCfg.enabled }, true)
                          }
                          className={`px-2.5 py-1 rounded-xl text-[10px] font-extrabold border transition-colors ${
                            recessCfg.enabled
                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] text-slate-900 dark:text-[#EFE9DB] border-[#365B43]'
                          }`}
                        >
                          {recessCfg.enabled ? 'Active' : 'Enable'}
                        </button>
                      </div>

                      {!recessCfg.enabled ? (
                        <button
                          type="button"
                          onClick={() =>
                            patchMouthRecess(
                              { ...createDefaultMouthRecessConfig(), enabled: true },
                              true
                            )
                          }
                          className="w-full py-1.5 px-2.5 rounded-xl text-[11px] font-extrabold bg-[#F3C454] hover:bg-[#F7D174] border border-[#2F503B] text-[#171C18] transition-colors"
                        >
                          Cut Smiling Open Semi-Circle Recess
                        </button>
                      ) : (
                        <>
                          {/* Sub-tabs for Cavity / 3D Tongue / 3D Teeth */}
                          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43]">
                            {(
                              [
                                { id: 'cavity', label: 'Recess' },
                                { id: 'tongue', label: tongueCfg.enabled ? 'Tongue ✓' : 'Tongue' },
                                { id: 'teeth', label: teethCfg.enabled ? 'Teeth ✓' : 'Teeth' },
                              ] as const
                            ).map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setMouthRecessSubTab(tab.id)}
                                className={`py-1 px-1.5 rounded-lg text-[10px] font-extrabold transition-colors ${
                                  mouthRecessSubTab === tab.id
                                    ? 'bg-[#F3C454] text-[#171C18]'
                                    : 'text-[#3C5C47] dark:text-[#9CB0A3] hover:text-slate-900 dark:hover:text-white'
                                }`}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>

                          {mouthRecessSubTab === 'cavity' && (
                            <>
                              <div className="flex items-center justify-between text-[10px] font-bold px-2 py-1 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43]/60">
                                <span className="text-[#3C5C47] dark:text-[#CBE0D2]">
                                  Shape: Smiling Semi-Circle
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    patchMouthRecess(
                                      {
                                        ...createDefaultMouthRecessConfig(),
                                        enabled: true,
                                        tongue: tongueCfg,
                                        teeth: teethCfg,
                                      },
                                      true
                                    )
                                  }
                                  className="text-[#1D8A52] dark:text-[#F3C454] hover:underline"
                                >
                                  Reset
                                </button>
                              </div>

                              <div className="space-y-2.5">
                                {renderSliderRow(
                                  'Mouth Half-Width',
                                  recessCfg.width,
                                  0.018,
                                  0.115,
                                  0.002,
                                  (val) => patchMouthRecess({ width: val }),
                                  'm'
                                )}
                                {renderSliderRow(
                                  'Semi-Circle Drop Height',
                                  recessCfg.height,
                                  0.01,
                                  0.085,
                                  0.002,
                                  (val) => patchMouthRecess({ height: val }),
                                  'm'
                                )}
                                {renderSliderRow(
                                  'Upper Lip Smile Curve',
                                  recessCfg.smileCurve,
                                  -0.02,
                                  0.028,
                                  0.001,
                                  (val) => patchMouthRecess({ smileCurve: val }),
                                  'm'
                                )}
                                {renderSliderRow(
                                  'Lower Curve Roundness',
                                  recessCfg.roundness,
                                  1.3,
                                  3.0,
                                  0.05,
                                  (val) => patchMouthRecess({ roundness: val })
                                )}
                                {renderSliderRow(
                                  'Corner Sharpness',
                                  recessCfg.cornerSharpness,
                                  0.1,
                                  1.0,
                                  0.02,
                                  (val) => patchMouthRecess({ cornerSharpness: val })
                                )}
                              </div>

                              <div className="pt-2 border-t border-[#365B43]/60 space-y-2.5">
                                {renderSliderRow(
                                  'Hollow Cavity Depth',
                                  recessCfg.depth,
                                  0.012,
                                  0.075,
                                  0.002,
                                  (val) => patchMouthRecess({ depth: val }),
                                  'm'
                                )}
                                {renderSliderRow(
                                  'Cut Edge Sharpness',
                                  recessCfg.edgeSharpness,
                                  0.15,
                                  1.0,
                                  0.02,
                                  (val) => patchMouthRecess({ edgeSharpness: val })
                                )}
                                {renderSliderRow(
                                  'Lip Bevel Width',
                                  recessCfg.lipBevel,
                                  0.0015,
                                  0.012,
                                  0.0005,
                                  (val) => patchMouthRecess({ lipBevel: val }),
                                  'm'
                                )}
                                {renderSliderRow(
                                  'Lip Rim Ridge Height',
                                  recessCfg.lipPuff,
                                  -0.0015,
                                  0.005,
                                  0.0003,
                                  (val) => patchMouthRecess({ lipPuff: val }),
                                  'm'
                                )}
                              </div>

                              <div className="pt-2 border-t border-[#365B43]/60 space-y-2.5">
                                {renderSliderRow(
                                  'Placement Up / Down',
                                  recessCfg.offsetY,
                                  -0.08,
                                  0.08,
                                  0.002,
                                  (val) => patchMouthRecess({ offsetY: val }),
                                  'm'
                                )}
                                {renderSliderRow(
                                  'Placement Left / Right',
                                  recessCfg.offsetX,
                                  -0.06,
                                  0.06,
                                  0.002,
                                  (val) => patchMouthRecess({ offsetX: val }),
                                  'm'
                                )}
                                {renderSliderRow(
                                  'Surface Depth (In ↔ Out)',
                                  recessCfg.offsetZ,
                                  -0.025,
                                  0.025,
                                  0.001,
                                  (val) => patchMouthRecess({ offsetZ: val }),
                                  'm'
                                )}
                                {renderSliderRow(
                                  'Mouth Pitch Tilt',
                                  recessCfg.tiltDeg,
                                  -40,
                                  40,
                                  1,
                                  (val) => patchMouthRecess({ tiltDeg: val }),
                                  '°'
                                )}
                                {renderSliderRow(
                                  'Lip Color Tint',
                                  recessCfg.lipTint,
                                  0,
                                  1.0,
                                  0.02,
                                  (val) => patchMouthRecess({ lipTint: val })
                                )}
                                {renderColorRow('Lip Edge Color', recessCfg.lipColor, (hex) =>
                                  patchMouthRecess({ lipColor: hex })
                                )}
                                {renderColorRow('Inner Cavity Color', recessCfg.cavityColor, (hex) =>
                                  patchMouthRecess({ cavityColor: hex })
                                )}
                              </div>
                            </>
                          )}

                          {mouthRecessSubTab === 'tongue' && (
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <label className="flex items-center gap-2 text-xs font-extrabold cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={tongueCfg.enabled}
                                    onChange={(e) =>
                                      patchTongue({ enabled: e.target.checked }, true)
                                    }
                                    className="accent-[#F3C454]"
                                  />
                                  <span>3D Sculpted Tongue</span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    patchTongue(createDefaultMouthTongueConfig(), true)
                                  }
                                  className="text-[10px] font-bold text-[#1D8A52] dark:text-[#F3C454] hover:underline"
                                >
                                  Reset
                                </button>
                              </div>

                              {tongueCfg.enabled && (
                                <>
                                  <div className="grid grid-cols-3 gap-1">
                                    {(
                                      [
                                        { id: 'rounded', label: 'Rounded' },
                                        { id: 'pointed', label: 'Pointed' },
                                        { id: 'wideFlat', label: 'Wide Flat' },
                                        { id: 'cleft', label: 'Forked' },
                                        { id: 'longBlep', label: 'Long Blep' },
                                      ] as { id: CharacterMouthTongueStyle; label: string }[]
                                    ).map((opt) => (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => patchTongue({ style: opt.id }, true)}
                                        className={`py-1 px-1.5 rounded-xl text-[10px] font-bold border truncate ${
                                          tongueCfg.style === opt.id
                                            ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                            : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    ))}
                                  </div>

                                  <div className="pt-1 space-y-2">
                                    {renderSliderRow(
                                      'Tongue Width',
                                      tongueCfg.width,
                                      0.35,
                                      1.35,
                                      0.02,
                                      (val) => patchTongue({ width: val }),
                                      '×'
                                    )}
                                    {renderSliderRow(
                                      'Tongue Length',
                                      tongueCfg.length,
                                      0.45,
                                      1.65,
                                      0.02,
                                      (val) => patchTongue({ length: val }),
                                      '×'
                                    )}
                                    {renderSliderRow(
                                      'Tongue Thickness',
                                      tongueCfg.thickness,
                                      0.35,
                                      1.8,
                                      0.03,
                                      (val) => patchTongue({ thickness: val }),
                                      '×'
                                    )}
                                    {renderSliderRow(
                                      'Tip Curl (Down ↔ Up)',
                                      tongueCfg.tipCurlDeg,
                                      -45,
                                      55,
                                      1,
                                      (val) => patchTongue({ tipCurlDeg: val }),
                                      '°'
                                    )}
                                    {renderSliderRow(
                                      'Center Groove Depth',
                                      tongueCfg.centerGroove,
                                      0,
                                      1.0,
                                      0.02,
                                      (val) => patchTongue({ centerGroove: val })
                                    )}
                                    {renderSliderRow(
                                      'Tip Roundness',
                                      tongueCfg.tipRoundness,
                                      0.2,
                                      1.5,
                                      0.04,
                                      (val) => patchTongue({ tipRoundness: val })
                                    )}
                                  </div>

                                  <div className="pt-2 border-t border-[#365B43]/60 space-y-2">
                                    {renderSliderRow(
                                      'Place Left / Right',
                                      tongueCfg.offsetX,
                                      -0.03,
                                      0.03,
                                      0.001,
                                      (val) => patchTongue({ offsetX: val }),
                                      'm'
                                    )}
                                    {renderSliderRow(
                                      'Place Up / Down',
                                      tongueCfg.offsetY,
                                      -0.03,
                                      0.03,
                                      0.001,
                                      (val) => patchTongue({ offsetY: val }),
                                      'm'
                                    )}
                                    {renderSliderRow(
                                      'Place Back ↔ Stick Out',
                                      tongueCfg.offsetZ,
                                      -0.02,
                                      0.045,
                                      0.001,
                                      (val) => patchTongue({ offsetZ: val }),
                                      'm'
                                    )}
                                    {renderSliderRow(
                                      'Tongue Pitch Tilt',
                                      tongueCfg.pitchDeg,
                                      -40,
                                      40,
                                      1,
                                      (val) => patchTongue({ pitchDeg: val }),
                                      '°'
                                    )}
                                    {renderSliderRow(
                                      'Tongue Side Angle',
                                      tongueCfg.yawDeg,
                                      -30,
                                      30,
                                      1,
                                      (val) => patchTongue({ yawDeg: val }),
                                      '°'
                                    )}
                                  </div>

                                  <div className="pt-2 border-t border-[#365B43]/60 space-y-2">
                                    {renderColorRow('Tongue Color', tongueCfg.color, (hex) =>
                                      patchTongue({ color: hex })
                                    )}
                                    {renderColorRow('Root Depth Color', tongueCfg.backColor, (hex) =>
                                      patchTongue({ backColor: hex })
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          )}

                          {mouthRecessSubTab === 'teeth' && (
                            <div className="space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <label className="flex items-center gap-2 text-xs font-extrabold cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={teethCfg.enabled}
                                    onChange={(e) =>
                                      patchTeeth({ enabled: e.target.checked }, true)
                                    }
                                    className="accent-[#2BB673]"
                                  />
                                  <span>3D Sculpted Teeth</span>
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    patchTeeth(createDefaultMouthTeethConfig(), true)
                                  }
                                  className="text-[10px] font-bold text-[#1D8A52] dark:text-[#F3C454] hover:underline"
                                >
                                  Reset
                                </button>
                              </div>

                              {teethCfg.enabled && (() => {
                                const effectiveRowTarget =
                                  teethCfg.archMode === 'upperOnly'
                                    ? 'upper'
                                    : teethCfg.archMode === 'lowerOnly'
                                      ? 'lower'
                                      : teethRowTarget;
                                const activeRowOverride =
                                  effectiveRowTarget === 'lower'
                                    ? teethCfg.lower
                                    : effectiveRowTarget === 'upper'
                                      ? teethCfg.upper
                                      : undefined;
                                const activeStyle: CharacterMouthTeethMode =
                                  activeRowOverride?.style ??
                                  (effectiveRowTarget === 'lower' && teethCfg.style === 'tusks'
                                    ? 'pointedTeeth'
                                    : teethCfg.style);
                                const activeToothCount = activeRowOverride?.toothCount ?? teethCfg.toothCount;
                                const activeWidthScale = activeRowOverride?.widthScale ?? teethCfg.widthScale;
                                const activeHeightScale = activeRowOverride?.heightScale ?? teethCfg.heightScale;
                                const activeThickness = activeRowOverride?.thicknessScale ?? teethCfg.thickness;
                                const activePointiness = activeRowOverride?.pointiness ?? teethCfg.pointiness;
                                const activeTipFlatness =
                                  activeRowOverride?.tipFlatness ?? teethCfg.tipFlatness ?? 0;
                                const activeRootWidthScale =
                                  activeRowOverride?.rootWidthScale ?? teethCfg.rootWidthScale ?? 1.0;
                                const activeTipWidthScale =
                                  activeRowOverride?.tipWidthScale ?? teethCfg.tipWidthScale ?? 1.0;
                                const activeGapSpacing = activeRowOverride?.gapSpacing ?? teethCfg.gapSpacing;
                                const activeCurveMatch = activeRowOverride?.curveMatch ?? teethCfg.curveMatch;
                                const activeVerticalCurve =
                                  activeRowOverride?.verticalCurve ?? teethCfg.verticalCurve ?? 1.0;
                                const activeOffsetX = activeRowOverride?.offsetX ?? teethCfg.offsetX;
                                const activeOffsetY = activeRowOverride?.offsetY ?? teethCfg.offsetY;
                                const activeOffsetZ = activeRowOverride?.offsetZ ?? teethCfg.offsetZ;
                                const activePitchDeg = activeRowOverride?.pitchDeg ?? teethCfg.pitchDeg;
                                const activeColor = activeRowOverride?.color ?? teethCfg.color;
                                const activeGumColor = activeRowOverride?.gumTintColor ?? teethCfg.gumTintColor;

                                const patchActiveRow = (
                                  patch: Partial<CharacterMouthTeethRowConfig>,
                                  immediate = false
                                ) => {
                                  if (effectiveRowTarget === 'upper') {
                                    patchTeeth(
                                      {
                                        upper: {
                                          style: activeStyle,
                                          toothCount: activeToothCount,
                                          widthScale: activeWidthScale,
                                          heightScale: activeHeightScale,
                                          thicknessScale: activeThickness,
                                          pointiness: activePointiness,
                                          tipFlatness: activeTipFlatness,
                                          rootWidthScale: activeRootWidthScale,
                                          tipWidthScale: activeTipWidthScale,
                                          gapSpacing: activeGapSpacing,
                                          curveMatch: activeCurveMatch,
                                          verticalCurve: activeVerticalCurve,
                                          offsetX: activeOffsetX,
                                          offsetY: activeOffsetY,
                                          offsetZ: activeOffsetZ,
                                          pitchDeg: activePitchDeg,
                                          color: activeColor,
                                          gumTintColor: activeGumColor,
                                          ...(teethCfg.upper ?? {}),
                                          ...patch,
                                        },
                                      },
                                      immediate
                                    );
                                  } else if (effectiveRowTarget === 'lower') {
                                    patchTeeth(
                                      {
                                        lower: {
                                          style: activeStyle,
                                          toothCount: activeToothCount,
                                          widthScale: activeWidthScale,
                                          heightScale: activeHeightScale,
                                          thicknessScale: activeThickness,
                                          pointiness: activePointiness,
                                          tipFlatness: activeTipFlatness,
                                          rootWidthScale: activeRootWidthScale,
                                          tipWidthScale: activeTipWidthScale,
                                          gapSpacing: activeGapSpacing,
                                          curveMatch: activeCurveMatch,
                                          verticalCurve: activeVerticalCurve,
                                          offsetX: activeOffsetX,
                                          offsetY: activeOffsetY,
                                          offsetZ: activeOffsetZ,
                                          pitchDeg: activePitchDeg,
                                          color: activeColor,
                                          gumTintColor: activeGumColor,
                                          ...(teethCfg.lower ?? {}),
                                          ...patch,
                                        },
                                      },
                                      immediate
                                    );
                                  } else {
                                    const basePatch: Partial<CharacterMouthTeethConfig> = {};
                                    if (patch.style !== undefined) basePatch.style = patch.style;
                                    if (patch.toothCount !== undefined) basePatch.toothCount = patch.toothCount;
                                    if (patch.widthScale !== undefined) basePatch.widthScale = patch.widthScale;
                                    if (patch.heightScale !== undefined) basePatch.heightScale = patch.heightScale;
                                    if (patch.thicknessScale !== undefined) basePatch.thickness = patch.thicknessScale;
                                    if (patch.pointiness !== undefined) basePatch.pointiness = patch.pointiness;
                                    if (patch.tipFlatness !== undefined) basePatch.tipFlatness = patch.tipFlatness;
                                    if (patch.rootWidthScale !== undefined) basePatch.rootWidthScale = patch.rootWidthScale;
                                    if (patch.tipWidthScale !== undefined) basePatch.tipWidthScale = patch.tipWidthScale;
                                    if (patch.gapSpacing !== undefined) basePatch.gapSpacing = patch.gapSpacing;
                                    if (patch.curveMatch !== undefined) basePatch.curveMatch = patch.curveMatch;
                                    if (patch.verticalCurve !== undefined) basePatch.verticalCurve = patch.verticalCurve;
                                    if (patch.offsetX !== undefined) basePatch.offsetX = patch.offsetX;
                                    if (patch.offsetY !== undefined) basePatch.offsetY = patch.offsetY;
                                    if (patch.offsetZ !== undefined) basePatch.offsetZ = patch.offsetZ;
                                    if (patch.pitchDeg !== undefined) basePatch.pitchDeg = patch.pitchDeg;
                                    if (patch.color !== undefined) basePatch.color = patch.color;
                                    if (patch.gumTintColor !== undefined) basePatch.gumTintColor = patch.gumTintColor;
                                    patchTeeth(
                                      {
                                        ...basePatch,
                                        upper: teethCfg.upper ? { ...teethCfg.upper, ...patch } : undefined,
                                        lower: teethCfg.lower ? { ...teethCfg.lower, ...patch } : undefined,
                                      },
                                      immediate
                                    );
                                  }
                                };

                                return (
                                  <>
                                    {/* Arch Visibility Mode */}
                                    <div className="grid grid-cols-3 gap-1">
                                      {(
                                        [
                                          { id: 'upperOnly', label: 'Upper Only' },
                                          { id: 'both', label: 'Top & Bottom' },
                                          { id: 'lowerOnly', label: 'Lower Only' },
                                        ] as { id: CharacterMouthTeethArchMode; label: string }[]
                                      ).map((opt) => (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          onClick={() => patchTeeth({ archMode: opt.id }, true)}
                                          className={`py-1 px-1 rounded-xl text-[10px] font-bold border truncate ${
                                            teethCfg.archMode === opt.id
                                              ? 'bg-[#2BB673] text-[#0D1A12] border-[#2F503B]'
                                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      ))}
                                    </div>

                                    {/* Top vs Bottom Row Target Selector (when both rows active) */}
                                    {teethCfg.archMode === 'both' && (
                                      <div className="flex items-center gap-1 p-1 rounded-xl bg-[#E6F0E4]/80 dark:bg-[#1B2F23]/80 border border-[#365B43]">
                                        <button
                                          type="button"
                                          onClick={() => setTeethRowTarget('upper')}
                                          className={`flex-1 py-1 px-1.5 rounded-lg text-[10px] font-extrabold transition-colors flex items-center justify-center gap-1 ${
                                            effectiveRowTarget === 'upper'
                                              ? 'bg-[#F3C454] text-[#171C18] shadow-sm'
                                              : 'text-slate-700 dark:text-[#CBE0D2] hover:bg-black/5'
                                          }`}
                                        >
                                          <span>Top Teeth</span>
                                          {teethCfg.upper && <span className="w-1.5 h-1.5 rounded-full bg-[#1D8A52]" />}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setTeethRowTarget('lower')}
                                          className={`flex-1 py-1 px-1.5 rounded-lg text-[10px] font-extrabold transition-colors flex items-center justify-center gap-1 ${
                                            effectiveRowTarget === 'lower'
                                              ? 'bg-[#F3C454] text-[#171C18] shadow-sm'
                                              : 'text-slate-700 dark:text-[#CBE0D2] hover:bg-black/5'
                                          }`}
                                        >
                                          <span>Bottom Teeth</span>
                                          {teethCfg.lower && <span className="w-1.5 h-1.5 rounded-full bg-[#1D8A52]" />}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setTeethRowTarget('both')}
                                          className={`py-1 px-1.5 rounded-lg text-[10px] font-extrabold transition-colors ${
                                            effectiveRowTarget === 'both'
                                              ? 'bg-[#2BB673] text-[#0D1A12] shadow-sm'
                                              : 'text-slate-700 dark:text-[#CBE0D2] hover:bg-black/5'
                                          }`}
                                        >
                                          Linked
                                        </button>
                                      </div>
                                    )}

                                    {/* Active Row Indicator & Reset */}
                                    <div className="flex items-center justify-between text-[11px] font-extrabold text-[#171C18] dark:text-[#F3C454] px-0.5">
                                      <span>
                                        Editing:{' '}
                                        {effectiveRowTarget === 'upper'
                                          ? 'Top Teeth Row'
                                          : effectiveRowTarget === 'lower'
                                            ? 'Bottom Teeth Row'
                                            : 'Both Rows (Linked)'}
                                      </span>
                                      {effectiveRowTarget === 'upper' && teethCfg.upper && (
                                        <button
                                          type="button"
                                          onClick={() => patchTeeth({ upper: undefined }, true)}
                                          className="text-[10px] text-slate-500 hover:text-red-500 underline"
                                        >
                                          Unlink &amp; Reset Top
                                        </button>
                                      )}
                                      {effectiveRowTarget === 'lower' && teethCfg.lower && (
                                        <button
                                          type="button"
                                          onClick={() => patchTeeth({ lower: undefined }, true)}
                                          className="text-[10px] text-slate-500 hover:text-red-500 underline"
                                        >
                                          Unlink &amp; Reset Bottom
                                        </button>
                                      )}
                                    </div>

                                    {/* Tooth Shape / Style */}
                                    <div className="grid grid-cols-2 gap-1">
                                      {(
                                        [
                                          { id: 'roundedTeeth', label: 'Rounded Row' },
                                          { id: 'smoothArch', label: 'Smooth Arch' },
                                          { id: 'pointedTeeth', label: 'Sharp / Spiky' },
                                          { id: 'buck', label: 'Buck Teeth' },
                                          { id: 'fangs', label: 'Fangs' },
                                          { id: 'tusks', label: 'Lower Tusks' },
                                        ] as { id: CharacterMouthTeethMode; label: string }[]
                                      ).map((opt) => (
                                        <button
                                          key={opt.id}
                                          type="button"
                                          onClick={() => patchActiveRow({ style: opt.id }, true)}
                                          className={`py-1 px-1.5 rounded-xl text-[10px] font-bold border truncate ${
                                            activeStyle === opt.id
                                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                                          }`}
                                        >
                                          {opt.label}
                                        </button>
                                      ))}
                                    </div>

                                    <div className="pt-1 space-y-2">
                                      {activeStyle !== 'buck' &&
                                        renderSliderRow(
                                          'Teeth Count',
                                          activeToothCount,
                                          2,
                                          10,
                                          1,
                                          (val) => patchActiveRow({ toothCount: val })
                                        )}
                                      {renderSliderRow(
                                        'Arch Width Span',
                                        activeWidthScale,
                                        0.4,
                                        1.45,
                                        0.02,
                                        (val) => patchActiveRow({ widthScale: val }),
                                        '×'
                                      )}
                                      {renderSliderRow(
                                        'Teeth Height / Length',
                                        activeHeightScale,
                                        0.35,
                                        1.85,
                                        0.03,
                                        (val) => patchActiveRow({ heightScale: val }),
                                        '×'
                                      )}
                                      {renderSliderRow(
                                        '3D Thickness',
                                        activeThickness,
                                        0.4,
                                        1.8,
                                        0.03,
                                        (val) => patchActiveRow({ thicknessScale: val }),
                                        '×'
                                      )}
                                      {renderSliderRow(
                                        'Crown Pointiness',
                                        activePointiness,
                                        0,
                                        1.0,
                                        0.02,
                                        (val) => patchActiveRow({ pointiness: val })
                                      )}
                                      {activeStyle !== 'smoothArch' &&
                                        renderSliderRow(
                                          activeStyle === 'buck' ? 'Buck End Flatness' : 'Flat Tooth Ends',
                                          activeTipFlatness,
                                          0,
                                          1.0,
                                          0.02,
                                          (val) => patchActiveRow({ tipFlatness: val })
                                        )}
                                      {activeStyle !== 'smoothArch' &&
                                        renderSliderRow(
                                          effectiveRowTarget === 'lower'
                                            ? 'Tooth Top (Tip) Width'
                                            : effectiveRowTarget === 'upper'
                                              ? 'Tooth Top Width'
                                              : 'Tooth Root Width',
                                          effectiveRowTarget === 'lower'
                                            ? activeTipWidthScale
                                            : activeRootWidthScale,
                                          0.35,
                                          2.2,
                                          0.03,
                                          (val) =>
                                            patchActiveRow(
                                              effectiveRowTarget === 'lower'
                                                ? { tipWidthScale: val }
                                                : { rootWidthScale: val }
                                            ),
                                          '×'
                                        )}
                                      {activeStyle !== 'smoothArch' &&
                                        renderSliderRow(
                                          effectiveRowTarget === 'lower'
                                            ? 'Tooth Bottom (Root) Width'
                                            : effectiveRowTarget === 'upper'
                                              ? 'Tooth Bottom Width'
                                              : 'Tooth Tip Width',
                                          effectiveRowTarget === 'lower'
                                            ? activeRootWidthScale
                                            : activeTipWidthScale,
                                          0.35,
                                          2.2,
                                          0.03,
                                          (val) =>
                                            patchActiveRow(
                                              effectiveRowTarget === 'lower'
                                                ? { rootWidthScale: val }
                                                : { tipWidthScale: val }
                                            ),
                                          '×'
                                        )}
                                      {activeStyle !== 'smoothArch' &&
                                        renderSliderRow(
                                          'Gap Between Teeth',
                                          activeGapSpacing,
                                          0,
                                          0.65,
                                          0.02,
                                          (val) => patchActiveRow({ gapSpacing: val })
                                        )}
                                      {renderSliderRow(
                                        'Dental Arch Curve',
                                        activeCurveMatch,
                                        0,
                                        1.3,
                                        0.03,
                                        (val) => patchActiveRow({ curveMatch: val })
                                      )}
                                      {renderSliderRow(
                                        'Lip Curve (Flat ↔ Curved)',
                                        activeVerticalCurve,
                                        0,
                                        1.4,
                                        0.02,
                                        (val) => patchActiveRow({ verticalCurve: val })
                                      )}
                                    </div>

                                    <div className="pt-2 border-t border-[#365B43]/60 space-y-2">
                                      {teethCfg.archMode === 'both' &&
                                        renderSliderRow(
                                          'Top ↔ Bottom Jaw Gap',
                                          teethCfg.jawGap,
                                          -0.015,
                                          0.025,
                                          0.001,
                                          (val) => patchTeeth({ jawGap: val }),
                                          'm'
                                        )}
                                      {renderSliderRow(
                                        'Place Left / Right',
                                        activeOffsetX,
                                        -0.025,
                                        0.025,
                                        0.001,
                                        (val) => patchActiveRow({ offsetX: val }),
                                        'm'
                                      )}
                                      {renderSliderRow(
                                        'Place Up / Down',
                                        activeOffsetY,
                                        -0.03,
                                        0.03,
                                        0.001,
                                        (val) => patchActiveRow({ offsetY: val }),
                                        'm'
                                      )}
                                      {renderSliderRow(
                                        'Place Deeper ↔ Forward',
                                        activeOffsetZ,
                                        -0.025,
                                        0.025,
                                        0.001,
                                        (val) => patchActiveRow({ offsetZ: val }),
                                        'm'
                                      )}
                                      {renderSliderRow(
                                        'Teeth Bite Tilt',
                                        activePitchDeg,
                                        -35,
                                        35,
                                        1,
                                        (val) => patchActiveRow({ pitchDeg: val }),
                                        '°'
                                      )}
                                    </div>

                                    <div className="pt-2 border-t border-[#365B43]/60 space-y-2">
                                      {renderColorRow('Enamel Color', activeColor, (hex) =>
                                        patchActiveRow({ color: hex })
                                      )}
                                      {renderColorRow('Root Gum Shade', activeGumColor, (hex) =>
                                        patchActiveRow({ gumTintColor: hex })
                                      )}
                                    </div>
                                  </>
                                );
                              })()}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* Voice & Speech Lip-Sync Test */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] space-y-2.5 border-2 border-[#365B43]">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-extrabold">Voice &amp; Speech Test</div>
                        <div className="text-[10px] text-[#3C5C47] dark:text-[#9CB0A3]">
                          {VOICE_ARCHETYPE_SPECS[resolvedArchetype].label} · {VOICE_MOOD_LABELS[resolvedMood]}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleTriggerSpeechTest()}
                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors ${
                          isTestingSpeech
                            ? 'bg-[#2BB673] border border-[#2F503B] text-[#0D1A12]'
                            : 'bg-[#F3C454] hover:bg-[#F7D174] border border-[#2F503B] text-[#171C18]'
                        }`}
                      >
                        {isTestingSpeech ? (
                          <Square size={11} fill="currentColor" />
                        ) : (
                          <Volume2 size={12} />
                        )}
                        <span>{isTestingSpeech ? 'Stop' : 'Test Speak'}</span>
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={testPhrase}
                        onChange={(e) => setTestPhrase(e.target.value)}
                        placeholder="Type a line to test voice & mouth lip-sync…"
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[11px] font-medium focus:outline-none focus:border-[#F3C454]"
                      />
                      <div className="grid grid-cols-3 gap-1">
                        {[
                          {
                            label: 'Whimsical',
                            line: 'Ooh! Look at the shiny magic sparkles, friend!',
                          },
                          {
                            label: 'Curious ?',
                            line: 'Wait... did you hear that strange sound over there?',
                          },
                          {
                            label: 'Villain !',
                            line: 'Fools! You dare trespass in my dark fortress?!',
                          },
                        ].map((sample) => (
                          <button
                            key={sample.label}
                            type="button"
                            onClick={() => handleTriggerSpeechTest(sample.line)}
                            className="py-1 px-1.5 rounded-lg text-[10px] font-bold bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB] hover:border-[#F3C454]"
                          >
                            {sample.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <label className="space-y-1">
                        <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#CBE0D2]">
                          Voice Archetype
                        </span>
                        <select
                          value={voiceProfile.archetype ?? 'auto'}
                          onChange={(e) =>
                            patchVoiceProfile({
                              archetype: e.target.value as GibberishVoiceArchetype,
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[11px] font-bold"
                        >
                          <option value="auto">Auto ({VOICE_ARCHETYPE_SPECS[resolvedArchetype].label})</option>
                          <option value="feminine">Feminine (High)</option>
                          <option value="masculine">Masculine (Warm)</option>
                          <option value="child">Child / Sprite</option>
                          <option value="elder">Elder / Wise</option>
                          <option value="villain">Villain (Gravelly)</option>
                          <option value="monster">Monster / Boss</option>
                          <option value="whimsical">Whimsical</option>
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="text-[10px] font-bold text-[#3C5C47] dark:text-[#CBE0D2]">
                          Emotional Tone
                        </span>
                        <select
                          value={voiceProfile.mood ?? 'auto'}
                          onChange={(e) =>
                            patchVoiceProfile({
                              mood: e.target.value as GibberishVoiceMood,
                            })
                          }
                          className="w-full px-2 py-1.5 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border-2 border-[#365B43] text-slate-900 dark:text-[#EFE9DB] text-[11px] font-bold"
                        >
                          <option value="auto">Auto ({VOICE_MOOD_LABELS[resolvedMood]})</option>
                          <option value="whimsical">Whimsical</option>
                          <option value="friendly">Friendly</option>
                          <option value="curious">Curious</option>
                          <option value="excited">Excited</option>
                          <option value="somber">Somber</option>
                          <option value="aggressive">Aggressive</option>
                          <option value="menacing">Menacing</option>
                        </select>
                      </label>
                    </div>

                    <div className="space-y-2 pt-1">
                      {renderSliderRow(
                        'Voice Pitch Shift',
                        voiceProfile.pitchShift ?? 1.0,
                        0.7,
                        1.45,
                        0.02,
                        (val) => patchVoiceProfile({ pitchShift: val }),
                        '×'
                      )}
                      {renderSliderRow(
                        'Speaking Cadence (Very Slow ↔ Brisk)',
                        voiceProfile.speakingSpeed ?? 1.0,
                        0.35,
                        1.25,
                        0.05,
                        (val) => patchVoiceProfile({ speakingSpeed: val }),
                        '×'
                      )}
                      {renderSliderRow(
                        'Mouth & Head Motion',
                        voiceProfile.expressiveness ?? 1.0,
                        0.3,
                        1.5,
                        0.05,
                        (val) => patchVoiceProfile({ expressiveness: val }),
                        '×'
                      )}
                    </div>
                  </div>

                  {/* Mouth, Flat Pink Tongue & Teeth */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-extrabold">2D Mouth Overlay</div>
                      {recessCfg.enabled && ext.beakStyle === 'none' && (
                        <span className="text-[10px] font-bold text-slate-500 dark:text-[#9CA5BC]">
                          Paused (3D Recess active)
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {MOUTH_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateDoc((d) => ({ ...d, mouthStyle: opt.id }), true)}
                          className={`py-1 px-1.5 rounded-xl text-[10px] font-bold border truncate ${
                            doc.mouthStyle === opt.id
                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {!(recessCfg.enabled && ext.beakStyle === 'none') && doc.mouthStyle !== 'none' && doc.mouthStyle !== 'beak' && (
                      <>
                        {renderSideSelector({
                          title: 'Mouth Side Controls',
                          mirrorSides: mouthCfg.mirrorSides,
                          onToggleMirror: (checked) => {
                            if (checked) setMouthEditSide('both');
                            else if (mouthEditSide === 'both') setMouthEditSide('left');
                            patchMouthConfig({ mirrorSides: checked }, true);
                          },
                          editSide: mouthEditSide,
                          onChangeSide: (side) => {
                            setMouthEditSide(side);
                            if (side === 'both' && !mouthCfg.mirrorSides) {
                              patchMouthConfig({ mirrorSides: true }, true);
                            }
                          },
                          sideEnabled: activeMouthSide.enabled,
                          onToggleEnabled: (enabled) => patchMouthSide({ enabled }, true),
                        })}

                        {renderSliderRow(
                          'Mouth Size',
                          activeMouthSide.size,
                          0.5,
                          1.75,
                          0.05,
                          (val) => patchMouthSide({ size: val }),
                          '×'
                        )}
                        {renderSliderRow(
                          'Mouth Width Scale',
                          activeMouthSide.widthScale,
                          0.5,
                          3.8,
                          0.05,
                          (val) => patchMouthSide({ widthScale: val }),
                          '×'
                        )}
                        {isOpenMouthStyle(doc.mouthStyle) &&
                          renderSliderRow(
                            'Mouth Openness',
                            activeMouthSide.openAmount,
                            0.3,
                            1.4,
                            0.04,
                            (val) => patchMouthSide({ openAmount: val })
                          )}
                        {renderSliderRow(
                          'Placement Up / Down',
                          activeMouthSide.offsetY,
                          -0.08,
                          0.08,
                          0.002,
                          (val) => patchMouthSide({ offsetY: val }),
                          'm'
                        )}
                        {renderSliderRow(
                          'Depth to Surface (Flush In ↔ Out)',
                          activeMouthSide.offsetZ,
                          -0.028,
                          0.028,
                          0.001,
                          (val) => patchMouthSide({ offsetZ: val }),
                          'm'
                        )}
                        {renderSliderRow(
                          mouthEditSide === 'both' ? 'Mouth Pitch Tilt' : 'Side Corner Tilt',
                          activeMouthSide.tiltDeg,
                          -45,
                          45,
                          1,
                          (val) => patchMouthSide({ tiltDeg: val }),
                          '°'
                        )}

                        {isOpenMouthStyle(doc.mouthStyle) ? (
                          <div className="pt-2 border-t border-[#365B43]/60 space-y-2.5">
                            <label className="flex items-center justify-between text-xs font-bold">
                              <span>Carve Muzzle Recess</span>
                              <input
                                type="checkbox"
                                checked={ext.mouthRecessEnabled}
                                onChange={(e) =>
                                  updateDoc((d) => ({ ...d, mouthRecessEnabled: e.target.checked }), true)
                                }
                                className="accent-[#2BB673]"
                              />
                            </label>
                            <label className="flex items-center justify-between text-xs font-bold">
                              <span>Mid-Pink Cartoon Tongue</span>
                              <input
                                type="checkbox"
                                checked={ext.mouthTongueEnabled}
                                onChange={(e) =>
                                  updateDoc((d) => ({ ...d, mouthTongueEnabled: e.target.checked }), true)
                                }
                                className="accent-[#EC4899]"
                              />
                            </label>
                            {ext.mouthTongueEnabled &&
                              renderColorRow('Tongue Color', ext.mouthTongueColor, (hex) =>
                                updateDoc((d) => ({ ...d, mouthTongueColor: hex }))
                              )}

                            <div className="text-xs font-extrabold pt-1">Teeth Style</div>
                            <div className="grid grid-cols-2 gap-1">
                              {TEETH_OPTIONS.map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    updateDoc((d) => ({ ...d, mouthTeethStyle: opt.id }), true)
                                  }
                                  className={`py-1 px-1.5 rounded-xl text-[10px] font-bold border truncate ${
                                    ext.mouthTeethStyle === opt.id
                                      ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                      : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>

                            {ext.mouthTeethStyle === 'buck' && (
                              <div className="p-2 rounded-xl bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] space-y-2">
                                {renderSliderRow(
                                  'Buck Teeth Size / Length',
                                  ext.buckTeethSize,
                                  0.5,
                                  1.8,
                                  0.05,
                                  (val) => updateDoc((d) => ({ ...d, buckTeethSize: val })),
                                  '×'
                                )}
                                {renderSliderRow(
                                  'Top Root Width',
                                  ext.buckTeethTopWidth,
                                  0.35,
                                  1.5,
                                  0.04,
                                  (val) => updateDoc((d) => ({ ...d, buckTeethTopWidth: val }))
                                )}
                                {renderSliderRow(
                                  'Bottom Tip Width',
                                  ext.buckTeethBottomWidth,
                                  0.35,
                                  1.5,
                                  0.04,
                                  (val) => updateDoc((d) => ({ ...d, buckTeethBottomWidth: val }))
                                )}
                              </div>
                            )}
                          </div>
                        ) : (
                          renderColorRow('Mouth Line Color', activeMouthSide.color, (hex) =>
                            patchMouthSide({ color: hex })
                          )
                        )}
                      </>
                    )}
                  </div>
                </>
                );
};
