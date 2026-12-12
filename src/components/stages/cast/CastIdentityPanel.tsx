import React, { useState } from 'react';
import {
  Box,
  MapPin,
  MessageCircle,
  Paintbrush,
  Shirt,
  Sparkles,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { getChatFontOption, resolveChatBubbleStyle, resolveChatDisplaySettings } from '../../../data/chatBubblePresets';
import { applyHeroAssetSkillDefaults } from '../../../data/heroTraits';
import { EntityKindMeta, PresetLibrary } from '../../../data/registries';
import type { MakerStore } from '../../../store/useMakerStore';
import { HERO_START_ENTITY_ID, type CreatureBodyId, type LevelEntity } from '../../../types/maker';
import { ChatBubbleView } from '../../character/ChatBubbleRenderer';
import type { ChatStudioTarget } from '../../character/ChatBubbleStudioModal';
import { DialogueVoiceEditor } from '../../character/DialogueVoiceEditor';
import { CastWardrobeDressingRoom } from './CastWardrobeDressingRoom';

export interface CastIdentityPanelProps {
  store: MakerStore;
  focusedTarget: 'hero' | 'entity';
  selectedEntity: LevelEntity | null;
  onOpenChatStudio: (target: ChatStudioTarget, tab?: 'bubble' | 'panel') => void;
  onOpenVertexPainter: (entityId: string) => void;
  onRehearseLine: (line: string) => void;
}

export const CastIdentityPanel: React.FC<CastIdentityPanelProps> = ({
  store,
  focusedTarget,
  selectedEntity,
  onOpenChatStudio,
  onOpenVertexPainter,
  onRehearseLine,
}) => {
  const { currentProject, customAssets } = store;
  const [lookTab, setLookTab] = useState<'wardrobe' | 'body'>('wardrobe');

  if (!currentProject) return null;

  const isHero = focusedTarget === 'hero' || !selectedEntity;

  if (isHero) {
    const heroCustomAsset = currentProject.heroCustomAssetId
      ? customAssets.find((a) => a.id === currentProject.heroCustomAssetId) ?? null
      : null;
    const bubbleStyle = resolveChatBubbleStyle(currentProject.heroChatBubble, 'hero');
    const fontOpt = getChatFontOption(bubbleStyle.fontFamily);
    const scale = currentProject.heroModelScale ?? 1;
    const wornCount = Object.keys(currentProject.heroWardrobe ?? {}).length;

    return (
      <div className="space-y-5">
        {/* Name */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
            Hero Name
          </div>
          <input
            type="text"
            value={currentProject.heroName}
            onChange={(e) =>
              store.updateProject('rename hero', (p) => ({ ...p, heroName: e.target.value }), false)
            }
            placeholder="Name your hero..."
            className="w-full text-xl font-black text-white bg-transparent border-b border-white/20 focus:border-[#F3C454] pb-1.5 focus:outline-none transition-colors"
          />
        </div>

        {/* Minimalist Switch: Dress Up | Body & Speech */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/25 border border-white/10">
          <button
            type="button"
            onClick={() => setLookTab('wardrobe')}
            className={`py-2 px-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors ${
              lookTab === 'wardrobe'
                ? 'bg-[#F3C454] text-[#0E2417]'
                : 'text-emerald-100/80 hover:text-white'
            }`}
          >
            <Shirt size={13} />
            <span>Dress Up{wornCount > 0 ? ` (${wornCount})` : ''}</span>
          </button>
          <button
            type="button"
            onClick={() => setLookTab('body')}
            className={`py-2 px-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors ${
              lookTab === 'body'
                ? 'bg-[#F3C454] text-[#0E2417]'
                : 'text-emerald-100/80 hover:text-white'
            }`}
          >
            <User size={13} />
            <span>Body &amp; Voice</span>
          </button>
        </div>

        {lookTab === 'wardrobe' ? (
          <CastWardrobeDressingRoom
            store={store}
            wardrobe={currentProject.heroWardrobe}
            onChangeWardrobe={(nextWardrobe, label, record = true) =>
              store.updateProject(
                label,
                (p) => ({ ...p, heroWardrobe: nextWardrobe }),
                record
              )
            }
          />
        ) : (
          <div className="space-y-6">
            {/* Look & 3D Body */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
                  Appearance &amp; 3D Rig
                </span>
                <button
                  type="button"
                  onClick={() => store.setShowingAssetVault(true)}
                  className="text-[11px] font-bold text-[#F3C454] hover:underline inline-flex items-center gap-1"
                >
                  <Upload size={11} />
                  <span>Upload .GLB</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={currentProject.heroBody}
                  onChange={(e) =>
                    store.updateProject('change hero look', (p) => ({ ...p, heroBody: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#F3C454]"
                >
                  {PresetLibrary.heroBodies.map((b) => (
                    <option key={b} value={b} className="bg-[#112419] text-white">
                      {b}
                    </option>
                  ))}
                </select>

                <select
                  value={currentProject.heroCustomAssetId ?? ''}
                  onChange={(e) => {
                    const chosenId = e.target.value || undefined;
                    const chosenAsset = chosenId
                      ? customAssets.find((a) => a.id === chosenId) ?? null
                      : null;
                    store.updateProject('change hero 3D model', (p) =>
                      applyHeroAssetSkillDefaults(p, chosenAsset)
                    );
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#F3C454]"
                >
                  <option value="" className="bg-[#112419] text-white">
                    Default Body ({currentProject.heroBody})
                  </option>
                  {customAssets.map((a) => (
                    <option key={a.id} value={a.id} className="bg-[#112419] text-white">
                      3D: {a.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Colors */}
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    { key: 'tunic', label: 'Tunic' },
                    { key: 'cloak', label: 'Cloak' },
                    { key: 'hair', label: 'Hair' },
                    { key: 'skin', label: 'Skin' },
                  ] as const
                ).map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex flex-col items-center gap-1 py-2 px-1 rounded-xl bg-white/5 hover:bg-white/10 cursor-pointer transition-colors"
                  >
                    <input
                      type="color"
                      value={currentProject.heroColors[key]}
                      onChange={(e) =>
                        store.updateProject(
                          'change hero color',
                          (p) => ({
                            ...p,
                            heroColors: { ...p.heroColors, [key]: e.target.value },
                          }),
                          false
                        )
                      }
                      className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer"
                    />
                    <span className="text-[10px] font-bold text-emerald-100/80">{label}</span>
                  </label>
                ))}
              </div>

              <button
                type="button"
                onClick={() =>
                  heroCustomAsset?.category === 'character'
                    ? store.openCharacterMaker(heroCustomAsset.id)
                    : store.openCharacterMaker()
                }
                className="w-full py-2.5 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-xs font-extrabold text-emerald-100 inline-flex items-center justify-center gap-2 transition-colors"
              >
                <User size={14} />
                <span>
                  {heroCustomAsset?.category === 'character'
                    ? 'Customize in Character Maker'
                    : 'Open Character Maker'}
                </span>
              </button>
            </div>

            {/* World Size */}
            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-emerald-100/85">World Size</span>
                <div className="flex items-center gap-2">
                  <span className="tabular-nums text-[#F3C454]">{scale.toFixed(2)}×</span>
                  {scale !== 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        store.updateProject('reset hero scale', (p) => ({ ...p, heroModelScale: 1 }))
                      }
                      className="text-[10px] text-emerald-200/75 hover:text-white underline"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
              <input
                type="range"
                min={0.35}
                max={3.0}
                step={0.05}
                value={scale}
                onChange={(e) =>
                  store.updateProject(
                    'hero model scale',
                    (p) => ({ ...p, heroModelScale: Number(e.target.value) }),
                    false
                  )
                }
                className="w-full accent-[#F3C454]"
              />
            </div>

            {/* Speech Bubble Style */}
            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
                  Speech Style · {fontOpt.label}
                </span>
                <button
                  type="button"
                  onClick={() => onRehearseLine(`Hello! I'm ${currentProject.heroName || 'ready'}!`)}
                  className="text-[11px] font-bold text-[#F3C454] hover:underline"
                >
                  Preview on Stage
                </button>
              </div>

              <div className="py-2 flex justify-center rounded-xl bg-black/20">
                <ChatBubbleView
                  speaker={currentProject.heroName || 'Hero'}
                  text="Adventure awaits!"
                  style={bubbleStyle}
                  kind="hero"
                  compact
                />
              </div>

              <button
                type="button"
                onClick={() => onOpenChatStudio('hero', 'bubble')}
                className="w-full py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <MessageCircle size={13} className="text-[#F3C454]" />
                <span>Customize Bubble &amp; Font</span>
              </button>
            </div>

            {/* Place in World CTA */}
            <div className="pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  store.setSelectedEntityID(HERO_START_ENTITY_ID);
                  store.setActiveWorldDomain('select');
                  store.setWorldTool('move');
                  store.setSelectedTab('world');
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-extrabold text-[#F3C454] inline-flex items-center justify-center gap-2 transition-colors"
              >
                <MapPin size={14} />
                <span>Move Hero Spawn in World</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ENTITY IDENTITY (NPC, Baddie, or Prop)
  const meta = EntityKindMeta[selectedEntity.kind];
  const boundAsset = selectedEntity.customAssetId
    ? customAssets.find((a) => a.id === selectedEntity.customAssetId) ?? null
    : null;
  const activeScale = boundAsset
    ? selectedEntity.modelScaleAdjust ?? 1
    : selectedEntity.scale;
  const bubbleStyle = resolveChatBubbleStyle(selectedEntity.chatBubble, selectedEntity.kind);
  const chatSettings = resolveChatDisplaySettings(currentProject.chatSettings);
  const sampleLine =
    selectedEntity.dialogue.trim().split('\n')[0] ||
    (selectedEntity.kind === 'baddie' ? 'Hey! Come back here!' : 'Hello, traveller!');
  const supportsClothing =
    selectedEntity.kind === 'npc' ||
    selectedEntity.kind === 'baddie' ||
    Boolean(selectedEntity.isBuddy);
  const entWornCount = Object.keys(selectedEntity.wardrobe ?? {}).length;

  return (
    <div className="space-y-5">
      {/* Name & Kind */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
          <span style={{ color: meta.tint }}>{meta.title}</span>
          {selectedEntity.isBoss && <span className="text-amber-300">Boss</span>}
        </div>
        <input
          type="text"
          value={selectedEntity.name}
          onChange={(e) =>
            store.updateEntity(
              selectedEntity.id,
              'rename',
              (ent) => ({ ...ent, name: e.target.value }),
              false
            )
          }
          className="w-full text-xl font-black text-white bg-transparent border-b border-white/20 focus:border-[#F3C454] pb-1.5 focus:outline-none"
        />
      </div>

      {supportsClothing && (
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/25 border border-white/10">
          <button
            type="button"
            onClick={() => setLookTab('wardrobe')}
            className={`py-2 px-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors ${
              lookTab === 'wardrobe'
                ? 'bg-[#F3C454] text-[#0E2417]'
                : 'text-emerald-100/80 hover:text-white'
            }`}
          >
            <Shirt size={13} />
            <span>Dress Up{entWornCount > 0 ? ` (${entWornCount})` : ''}</span>
          </button>
          <button
            type="button"
            onClick={() => setLookTab('body')}
            className={`py-2 px-2 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition-colors ${
              lookTab === 'body'
                ? 'bg-[#F3C454] text-[#0E2417]'
                : 'text-emerald-100/80 hover:text-white'
            }`}
          >
            <User size={13} />
            <span>Body &amp; Voice</span>
          </button>
        </div>
      )}

      {supportsClothing && lookTab === 'wardrobe' ? (
        <CastWardrobeDressingRoom
          store={store}
          wardrobe={selectedEntity.wardrobe}
          onChangeWardrobe={(nextWardrobe, label, record = true) =>
            store.updateEntity(
              selectedEntity.id,
              label,
              (ent) => ({ ...ent, wardrobe: nextWardrobe }),
              record
            )
          }
        />
      ) : (
        <div className="space-y-6">
          {/* 3D Appearance & Creature Picker */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
                3D Model &amp; Style
              </span>
              <button
                type="button"
                onClick={() => store.setShowingAssetVault(true)}
                className="text-[11px] font-bold text-[#F3C454] hover:underline inline-flex items-center gap-1"
              >
                <Box size={11} />
                <span>3D Vault</span>
              </button>
            </div>

            <select
              value={selectedEntity.customAssetId ?? ''}
              onChange={(e) =>
                store.updateEntity(selectedEntity.id, 'bind 3D model', (ent) => ({
                  ...ent,
                  customAssetId: e.target.value || undefined,
                }))
              }
              className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#F3C454]"
            >
              <option value="" className="bg-[#112419] text-white">
                Built-in Look ({meta.title})
              </option>
              {customAssets.map((a) => (
                <option key={a.id} value={a.id} className="bg-[#112419] text-white">
                  {a.name} ({a.category})
                </option>
              ))}
            </select>

            {selectedEntity.kind === 'npc' && (
              <select
                value={selectedEntity.creatureType ?? ''}
                onChange={(e) =>
                  store.updateEntity(selectedEntity.id, 'change creature appearance', (ent) => ({
                    ...ent,
                    creatureType: (e.target.value || undefined) as CreatureBodyId | undefined,
                  }))
                }
                className="w-full px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-[#F3C454]"
              >
                <option value="" className="bg-[#112419] text-white">Default Townsperson</option>
                {(['Skunk', 'Porcupine', 'Mole Rat', 'Vulture', 'Duckling', 'Squirrel', 'Badger', 'Owl'] as CreatureBodyId[]).map((c) => (
                  <option key={c} value={c} className="bg-[#112419] text-white">
                    {c}
                  </option>
                ))}
              </select>
            )}

            <div className="flex flex-wrap gap-2">
              {(boundAsset?.category === 'character' ||
                selectedEntity.kind === 'npc' ||
                selectedEntity.kind === 'baddie') && (
                <button
                  type="button"
                  onClick={() =>
                    boundAsset?.category === 'character'
                      ? store.openCharacterMaker(boundAsset.id)
                      : store.openCharacterMaker()
                  }
                  className="flex-1 min-w-[140px] py-2 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
                >
                  <User size={13} />
                  <span>Character Maker</span>
                </button>
              )}

              {(selectedEntity.kind === 'npc' || selectedEntity.kind === 'baddie') && (
                <button
                  type="button"
                  onClick={() =>
                    store.openMonsterMaker({
                      entityId: selectedEntity.id,
                      blueprint: selectedEntity.monsterConfig ?? undefined,
                    })
                  }
                  className="flex-1 min-w-[140px] py-2 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
                >
                  <Sparkles size={13} className="text-[#F3C454]" />
                  <span>{selectedEntity.monsterConfig ? 'Edit Creature' : 'Creature Maker'}</span>
                </button>
              )}

              {selectedEntity.kind !== 'fxEmitter' && (
                <button
                  type="button"
                  onClick={() => onOpenVertexPainter(selectedEntity.id)}
                  className="flex-1 min-w-[140px] py-2 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
                >
                  <Paintbrush size={13} className="text-emerald-300" />
                  <span>Vertex Paint</span>
                </button>
              )}
            </div>
          </div>

          {/* World Size & Height */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <div className="space-y-1">
              <div className="flex justify-between text-xs font-bold">
                <span className="text-emerald-100/85">World Size</span>
                <span className="tabular-nums text-[#F3C454]">{activeScale.toFixed(2)}×</span>
              </div>
              <input
                type="range"
                min={0.25}
                max={3.5}
                step={0.05}
                value={activeScale}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  store.updateEntity(
                    selectedEntity.id,
                    'model scale',
                    (ent) => (boundAsset ? { ...ent, modelScaleAdjust: val } : { ...ent, scale: val }),
                    false
                  );
                }}
                className="w-full accent-[#F3C454]"
              />
            </div>

            {boundAsset && (
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-bold">
                  <span className="text-emerald-100/85">Ground Height (Y)</span>
                  <span className="tabular-nums text-emerald-200">
                    {(selectedEntity.modelOffsetY ?? 0).toFixed(2)}m
                  </span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1.5}
                  step={0.05}
                  value={selectedEntity.modelOffsetY ?? 0}
                  onChange={(e) =>
                    store.updateEntity(
                      selectedEntity.id,
                      'model offset Y',
                      (ent) => ({ ...ent, modelOffsetY: Number(e.target.value) }),
                      false
                    )
                  }
                  className="w-full accent-[#F3C454]"
                />
              </div>
            )}
          </div>

          {/* Speech & Dialogue */}
          {(selectedEntity.kind === 'npc' ||
            selectedEntity.kind === 'sign' ||
            selectedEntity.kind === 'baddie') && (
            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/70">
                  {selectedEntity.kind === 'baddie'
                    ? 'Battle Cry'
                    : selectedEntity.kind === 'sign'
                    ? 'Sign Text'
                    : 'Greeting Line'}
                </span>
                <button
                  type="button"
                  onClick={() => onRehearseLine(sampleLine)}
                  className="text-[11px] font-bold text-[#F3C454] hover:underline"
                >
                  Say on Stage
                </button>
              </div>

              <textarea
                rows={2}
                value={selectedEntity.dialogue}
                onChange={(e) =>
                  store.updateEntity(
                    selectedEntity.id,
                    'edit dialogue',
                    (ent) => ({ ...ent, dialogue: e.target.value }),
                    false
                  )
                }
                placeholder="Write what they say..."
                className="w-full p-2.5 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white placeholder:text-white/40 focus:outline-none focus:border-[#F3C454] resize-none"
              />

              <DialogueVoiceEditor
                dialogueText={selectedEntity.dialogue}
                voiceConfig={selectedEntity.voiceConfig}
                projectChatSettings={chatSettings}
                speakerName={selectedEntity.name}
                entityKind={selectedEntity.kind}
                isBoss={selectedEntity.isBoss}
                compact
                onChange={(nextVoice) =>
                  store.updateEntity(
                    selectedEntity.id,
                    'update dialogue voice-over',
                    (ent) => ({ ...ent, voiceConfig: nextVoice }),
                    true
                  )
                }
              />

              <div className="py-2 flex justify-center rounded-xl bg-black/20">
                <ChatBubbleView
                  speaker={selectedEntity.name}
                  text={sampleLine}
                  style={bubbleStyle}
                  kind={selectedEntity.kind}
                  compact
                />
              </div>

              <button
                type="button"
                onClick={() => onOpenChatStudio(selectedEntity.id, 'bubble')}
                className="w-full py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5"
              >
                <MessageCircle size={13} className="text-[#F3C454]" />
                <span>Customize Bubble &amp; Font</span>
              </button>
            </div>
          )}

          {/* World & Delete actions */}
          <div className="flex items-center gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => {
                store.setSelectedEntityID(selectedEntity.id);
                store.setActiveWorldDomain('select');
                store.setWorldTool('move');
                store.setSelectedTab('world');
              }}
              className="flex-1 py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-extrabold text-[#F3C454] inline-flex items-center justify-center gap-1.5"
            >
              <MapPin size={13} />
              <span>Place in World</span>
            </button>

            <button
              type="button"
              onClick={() => store.deleteEntity(selectedEntity.id)}
              className="py-2.5 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-xs font-extrabold text-rose-200 inline-flex items-center justify-center gap-1.5"
              title={`Delete ${selectedEntity.name}`}
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

