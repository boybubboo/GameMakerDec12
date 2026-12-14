import type { CharacterMakerDoc } from '../../../../types/maker';
import React from 'react';
import {
  Sparkles,
} from 'lucide-react';
import type { ResolvedCharacterExtras } from '../../../../three/characterMakerBuilder';
import type { InspectorTab } from '../constants';
import { EAR_OPTIONS, HORN_OPTIONS, WING_OPTIONS, TAIL_OPTIONS } from '../constants';
import type { ColorRowRenderer, DocUpdater, SliderRowRenderer } from '../uiControls';

export interface ExtrasTabProps {
  doc: CharacterMakerDoc;
  ext: ResolvedCharacterExtras;
  updateDoc: DocUpdater;
  setInspectorTab: React.Dispatch<React.SetStateAction<InspectorTab>>;
  renderSliderRow: SliderRowRenderer;
  renderColorRow: ColorRowRenderer;
}

export const ExtrasTab: React.FC<ExtrasTabProps> = ({
  doc,
  ext,
  updateDoc,
  setInspectorTab,
  renderSliderRow,
  renderColorRow,
}) => (
                <>
                  {/* Ears */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <div className="text-xs font-extrabold">Ears &amp; Antennae</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {EAR_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateDoc(
                              (d) => ({
                                ...d,
                                earStyle: opt.id,
                                earBaseScale: undefined,
                                earTipScale: undefined,
                                earLengthScale: undefined,
                                earPointiness: undefined,
                              }),
                              true
                            )
                          }
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border ${
                            doc.earStyle === opt.id
                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {doc.earStyle !== 'none' && (
                      <>
                        {renderSliderRow(
                          'Ear Size',
                          doc.earSize,
                          0.55,
                          2.0,
                          0.05,
                          (val) => updateDoc((d) => ({ ...d, earSize: val })),
                          '×'
                        )}
                        {renderSliderRow(
                          'Outward Reach',
                          doc.earLengthScale ?? ext.earLengthScale,
                          0.45,
                          1.85,
                          0.02,
                          (val) => updateDoc((d) => ({ ...d, earLengthScale: val })),
                          '×'
                        )}
                        {doc.earStyle !== 'antennae' && (
                          <div className="pt-2 border-t border-[#365B43]/60 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-[#3C5C47] dark:text-[#CBE0D2]">
                                Curve &amp; Point Shape
                              </span>
                              {(doc.earBaseScale !== undefined ||
                                doc.earTipScale !== undefined ||
                                doc.earLengthScale !== undefined ||
                                doc.earPointiness !== undefined) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateDoc(
                                      (d) => ({
                                        ...d,
                                        earBaseScale: undefined,
                                        earTipScale: undefined,
                                        earLengthScale: undefined,
                                        earPointiness: undefined,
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
                              'Base Size (At Head)',
                              doc.earBaseScale ?? ext.earBaseScale,
                              0.4,
                              1.9,
                              0.02,
                              (val) => updateDoc((d) => ({ ...d, earBaseScale: val })),
                              '×'
                            )}
                            {renderSliderRow(
                              'Outward End Size',
                              doc.earTipScale ?? ext.earTipScale,
                              0.4,
                              2.1,
                              0.02,
                              (val) => updateDoc((d) => ({ ...d, earTipScale: val })),
                              '×'
                            )}
                            {renderSliderRow(
                              'Tip Pointiness (Round ↔ Pointed)',
                              doc.earPointiness ?? ext.earPointiness,
                              0.0,
                              1.0,
                              0.02,
                              (val) => updateDoc((d) => ({ ...d, earPointiness: val }))
                            )}
                          </div>
                        )}
                        {renderSliderRow(
                          'Ear Tilt',
                          doc.earTilt,
                          -0.6,
                          0.8,
                          0.05,
                          (val) => updateDoc((d) => ({ ...d, earTilt: val }))
                        )}
                        <div className="pt-2 border-t border-[#365B43]/40 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                              Ear Placement
                            </span>
                            {(Math.abs(doc.earOffsetX ?? 0) > 0.001 ||
                              Math.abs(doc.earOffsetY ?? 0) > 0.001 ||
                              Math.abs(doc.earOffsetZ ?? 0) > 0.001) && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateDoc(
                                    (d) => ({
                                      ...d,
                                      earOffsetX: 0,
                                      earOffsetY: 0,
                                      earOffsetZ: 0,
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
                            'Ear Vertical Position (Down ↔ Up)',
                            doc.earOffsetY ?? 0,
                            -0.14,
                            0.14,
                            0.004,
                            (val) => updateDoc((d) => ({ ...d, earOffsetY: val })),
                            'm'
                          )}
                          {renderSliderRow(
                            'Ear Side Spacing (In ↔ Out)',
                            doc.earOffsetX ?? 0,
                            -0.09,
                            0.09,
                            0.004,
                            (val) => updateDoc((d) => ({ ...d, earOffsetX: val })),
                            'm'
                          )}
                          {renderSliderRow(
                            'Ear Forward / Back',
                            doc.earOffsetZ ?? 0,
                            -0.09,
                            0.09,
                            0.004,
                            (val) => updateDoc((d) => ({ ...d, earOffsetZ: val })),
                            'm'
                          )}
                        </div>
                        {renderColorRow('Ear Color', doc.earColor, (hex) =>
                          updateDoc((d) => ({ ...d, earColor: hex }))
                        )}
                        {doc.earStyle !== 'antennae' && (
                          <div className="pt-2 border-t border-[#365B43]/40 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                                Inner Ear Inset
                              </span>
                              <label className="flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={doc.innerEarEnabled !== false}
                                  onChange={(e) =>
                                    updateDoc((d) => ({ ...d, innerEarEnabled: e.target.checked }), true)
                                  }
                                  className="accent-[#2BB673]"
                                />
                                <span>Enabled</span>
                              </label>
                            </div>
                            {doc.innerEarEnabled !== false && (
                              <>
                                {renderSliderRow(
                                  'Inner Ear Scale (Smaller ↔ Bigger)',
                                  doc.innerEarScale ?? 0.74,
                                  0.22,
                                  1.15,
                                  0.02,
                                  (val) => updateDoc((d) => ({ ...d, innerEarScale: val })),
                                  '×'
                                )}
                                {renderSliderRow(
                                  'Inner Ear Depth (Shallow ↔ Deep)',
                                  doc.innerEarDepth ?? 0.42,
                                  0.0,
                                  1.0,
                                  0.02,
                                  (val) => updateDoc((d) => ({ ...d, innerEarDepth: val }))
                                )}
                                {renderColorRow(
                                  'Inner Ear Color',
                                  doc.innerEarColor ?? '#F9A8D4',
                                  (hex) => updateDoc((d) => ({ ...d, innerEarColor: hex }))
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Tail */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold">Tail</span>
                      {doc.tailStyle === 'squirrelPlume' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateDoc(
                              (d) => ({
                                ...d,
                                tailCurl: 0.95,
                                tailSCurve: 0.92,
                                tailTipCurl: 0.95,
                                tailPitchDeg: -10,
                                tailProfile: {
                                  ...d.tailProfile,
                                  startRadius: 0.068,
                                  midRadius: 0.145,
                                  endRadius: 0.085,
                                  length: Math.max(d.tailProfile.length, 0.84),
                                },
                              }),
                              true
                            )
                          }
                          className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-[#F3C454] border border-[#2F503B] text-[#171C18] hover:bg-[#F7D174] transition-colors"
                        >
                          Storybook S-Curve
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {TAIL_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            updateDoc((d) => {
                              if (opt.id === 'squirrelPlume' && d.tailStyle !== 'squirrelPlume') {
                                return {
                                  ...d,
                                  tailStyle: 'squirrelPlume',
                                  tailCurl: 0.95,
                                  tailSCurve: 0.92,
                                  tailTipCurl: 0.95,
                                  tailPitchDeg: -10,
                                  tailProfile: {
                                    ...d.tailProfile,
                                    length: Math.max(d.tailProfile.length, 0.84),
                                    midRadius: Math.max(d.tailProfile.midRadius, 0.145),
                                    startRadius: Math.max(d.tailProfile.startRadius, 0.068),
                                    endRadius: Math.max(d.tailProfile.endRadius, 0.085),
                                  },
                                };
                              }
                              return { ...d, tailStyle: opt.id };
                            }, true)
                          }
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border ${
                            doc.tailStyle === opt.id
                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {doc.tailStyle !== 'none' && (
                      <>
                        {renderSliderRow(
                          'Tail Length',
                          doc.tailProfile.length,
                          0.2,
                          1.2,
                          0.02,
                          (val) =>
                            updateDoc((d) => ({
                              ...d,
                              tailProfile: { ...d.tailProfile, length: val },
                            })),
                          'm'
                        )}
                        {renderSliderRow(
                          'Tail Thickness',
                          doc.tailProfile.midRadius,
                          0.03,
                          0.24,
                          0.005,
                          (val) =>
                            updateDoc((d) => ({
                              ...d,
                              tailProfile: {
                                ...d.tailProfile,
                                midRadius: val,
                                endRadius: Math.max(0.016, Math.min(val * 0.72, d.tailProfile.endRadius)),
                              },
                            })),
                          'm'
                        )}
                        {renderSliderRow(
                          'Tail Root Pivot',
                          doc.tailPitchDeg ?? 0,
                          -55,
                          45,
                          1,
                          (val) => updateDoc((d) => ({ ...d, tailPitchDeg: val })),
                          '°'
                        )}
                        {renderSliderRow(
                          'Tail Curl Up/Down',
                          doc.tailCurl,
                          -0.5,
                          1.2,
                          0.05,
                          (val) => updateDoc((d) => ({ ...d, tailCurl: val }))
                        )}
                        {doc.tailStyle !== 'bunnyCotton' && doc.tailStyle !== 'birdTail' && (
                          <>
                            {renderSliderRow(
                              'S-Curve Depth',
                              doc.tailSCurve ?? (doc.tailStyle === 'squirrelPlume' ? 0.92 : 0.45),
                              -0.4,
                              1.5,
                              0.05,
                              (val) => updateDoc((d) => ({ ...d, tailSCurve: val }))
                            )}
                            {renderSliderRow(
                              'Tip Hook Curl',
                              doc.tailTipCurl ?? (doc.tailStyle === 'squirrelPlume' ? 0.95 : 0.55),
                              -0.4,
                              1.6,
                              0.05,
                              (val) => updateDoc((d) => ({ ...d, tailTipCurl: val }))
                            )}
                          </>
                        )}
                        {renderColorRow('Tail Color', doc.tailProfile.color, (hex) =>
                          updateDoc((d) => ({
                            ...d,
                            tailProfile: { ...d.tailProfile, color: hex },
                          }))
                        )}
                      </>
                    )}
                  </div>

                  {/* Horns */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold">Horns</span>
                      <div className="flex gap-1">
                        {([0, 1, 2, 4] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => updateDoc((d) => ({ ...d, hornCount: cnt }), true)}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold ${
                              doc.hornCount === cnt
                                ? 'bg-[#F3C454] border border-[#2F503B] text-[#171C18]'
                                : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                    </div>
                    {doc.hornCount > 0 && (
                      <>
                        <div className="grid grid-cols-2 gap-1.5">
                          {HORN_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => updateDoc((d) => ({ ...d, hornStyle: opt.id }), true)}
                              className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border ${
                                doc.hornStyle === opt.id
                                  ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                                  : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                        {renderSliderRow(
                          'Horn Length',
                          doc.hornLength,
                          0.1,
                          0.52,
                          0.01,
                          (val) => updateDoc((d) => ({ ...d, hornLength: val })),
                          'm'
                        )}
                        {renderSliderRow(
                          'Horn Thickness',
                          doc.hornThickness,
                          0.02,
                          0.09,
                          0.003,
                          (val) => updateDoc((d) => ({ ...d, hornThickness: val })),
                          'm'
                        )}
                        {renderColorRow('Horn Color', doc.hornColor, (hex) =>
                          updateDoc((d) => ({ ...d, hornColor: hex }))
                        )}
                      </>
                    )}
                  </div>

                  {/* Wings */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <div className="text-xs font-extrabold">Wings</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {WING_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateDoc((d) => ({ ...d, wingStyle: opt.id }), true)}
                          className={`py-1.5 px-2 rounded-xl text-[11px] font-bold border ${
                            doc.wingStyle === opt.id
                              ? 'bg-[#F3C454] text-[#171C18] border-[#2F503B]'
                              : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {doc.wingStyle !== 'none' && (
                      <>
                        {renderSliderRow(
                          'Wing Span',
                          doc.wingSpan,
                          0.3,
                          1.1,
                          0.02,
                          (val) => updateDoc((d) => ({ ...d, wingSpan: val })),
                          'm'
                        )}
                        {renderSliderRow(
                          'Wing Fold (Spread ↔ Tucked)',
                          ext.wingFold,
                          0,
                          1,
                          0.04,
                          (val) => updateDoc((d) => ({ ...d, wingFold: val }))
                        )}
                        {renderColorRow('Wing Color', doc.wingColor, (hex) =>
                          updateDoc((d) => ({ ...d, wingColor: hex }))
                        )}
                        {renderColorRow('Wing Tip / Trim Color', ext.wingTipColor, (hex) =>
                          updateDoc((d) => ({ ...d, wingTipColor: hex }))
                        )}
                      </>
                    )}
                  </div>

                  {/* Whiskers & Hair */}
                  <div className="p-3 rounded-2xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold">Whisker Pairs</span>
                      <div className="flex gap-1">
                        {([0, 1, 2, 3] as const).map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => updateDoc((d) => ({ ...d, whiskerPairs: cnt }), true)}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold ${
                              doc.whiskerPairs === cnt
                                ? 'bg-[#F3C454] border border-[#2F503B] text-[#171C18]'
                                : 'bg-[#E6F0E4] dark:bg-[#1B2F23] border border-[#365B43] text-slate-900 dark:text-[#EFE9DB]'
                            }`}
                          >
                            {cnt}
                          </button>
                        ))}
                      </div>
                    </div>
                    {doc.whiskerPairs > 0 && (
                      <>
                        {renderSliderRow(
                          'Whisker Length',
                          doc.whiskerLength,
                          0.08,
                          0.3,
                          0.01,
                          (val) => updateDoc((d) => ({ ...d, whiskerLength: val })),
                          'm'
                        )}
                        {renderColorRow('Whisker Color', doc.whiskerColor, (hex) =>
                          updateDoc((d) => ({ ...d, whiskerColor: hex }))
                        )}
                      </>
                    )}

                    <div className="pt-2 border-t border-[#365B43]/40">
                      <button
                        type="button"
                        onClick={() => setInspectorTab('coat')}
                        className="w-full py-2 px-3 rounded-xl bg-[#F3C454] hover:bg-[#F7D174] border-2 border-[#2F503B] text-[#171C18] text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Sparkles size={13} />
                        <span>Open Hair, Fur, Scales &amp; Spikes Studio →</span>
                      </button>
                    </div>
                  </div>
                </>
);
