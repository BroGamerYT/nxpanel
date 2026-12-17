/**
 * Zweisprachige (DE / EN) Beschreibungen fuer haeufige Gameserver-Konfigurationsschluessel
 * (ARK: Survival Ascended / Evolved, Minecraft, Palworld, Source/Generic).
 *
 * Wird im ConfigFormEditor als Fallback angezeigt, wenn in der Datei selbst kein
 * Kommentar ueber dem Eintrag steht.
 */

export type ConfigLang = 'de' | 'en';

interface LocalizedDesc {
  de: string;
  en: string;
}

const ARK_STAT_NAMES: Record<string, LocalizedDesc> = {
  '0': { de: 'Gesundheit', en: 'Health' },
  '1': { de: 'Ausdauer', en: 'Stamina' },
  '2': { de: 'Betäubung (Torpor)', en: 'Torpidity' },
  '3': { de: 'Sauerstoff', en: 'Oxygen' },
  '4': { de: 'Nahrung', en: 'Food' },
  '5': { de: 'Wasser', en: 'Water' },
  '6': { de: 'Temperatur', en: 'Temperature' },
  '7': { de: 'Gewicht', en: 'Weight' },
  '8': { de: 'Nahkampfschaden', en: 'Melee Damage' },
  '9': { de: 'Bewegungsgeschwindigkeit', en: 'Movement Speed' },
  '10': { de: 'Resistenz (Fortitude)', en: 'Fortitude' },
  '11': { de: 'Herstellungsgeschwindigkeit', en: 'Crafting Speed' },
};

const RAW_DESCRIPTIONS: Record<string, LocalizedDesc> = {
  // === ARK: Game.ini ([/Script/ShooterGame.ShooterGameMode]) ===
  bDisableGenesisMissions: {
    de: 'Deaktiviert Genesis-Missionen auf der Karte.',
    en: 'Disables Genesis missions on the map.',
  },
  bIgnoreStructuresPreventionVolumes: {
    de: 'Erlaubt Bauen in normalerweise gesperrten Zonen (z. B. Missions- oder Ressourcenbereiche).',
    en: 'Allows building inside normally restricted structure prevention volumes.',
  },
  bGenesisUseStructuresPreventionVolumes: {
    de: 'Aktiviert Genesis-Bauverbotszonen rund um Missionen.',
    en: 'Enables Genesis structure prevention volumes around missions.',
  },
  bShowCreativeMode: {
    de: 'Zeigt die Kreativmodus-Option im Pausenmenü an.',
    en: 'Shows the Creative Mode option in the pause menu.',
  },
  bAutoUnlockAllEngrams: {
    de: 'Schaltet alle Engramme automatisch beim Erreichen des jeweiligen Levels frei.',
    en: 'Automatically unlocks all engrams upon reaching the required level.',
  },
  MaxTribeLogs: {
    de: 'Maximale Anzahl gespeicherter Einträge im Stamm-Protokoll (Tribe Log).',
    en: 'Maximum number of entries stored in the Tribe Log.',
  },
  bDisableFriendlyFire: {
    de: 'Verhindert Schaden an eigenen Stammesmitgliedern, Dinos und Strukturen (PvP).',
    en: 'Prevents damaging your own tribe members, dinos, and structures (PvP).',
  },
  bUseCorpseLocator: {
    de: 'Zeigt einen grünen Lichtstrahl an der Position der eigenen Leiche.',
    en: 'Displays a green light beam at your corpse location.',
  },
  bDisableStructurePlacementCollision: {
    de: 'Erlaubt Strukturen, beim Platzieren in Gelände oder andere Objekte hineinzuragen.',
    en: 'Allows structures to clip into terrain or other objects when placing.',
  },
  bAllowUnlimitedRespecs: {
    de: 'Erlaubt unbegrenzte Nutzung von Mindwipe Tonic ohne Level-Cooldown.',
    en: 'Allows unlimited Mindwipe Tonic respecs without level cooldown.',
  },
  bPvEDisableFriendlyFire: {
    de: 'Verhindert Friendly Fire unter Stammesmitgliedern im PvE-Modus.',
    en: 'Prevents friendly fire between tribe members in PvE mode.',
  },
  bFlyerPlatformAllowUnalignedDinoBasing: {
    de: 'Erlaubt fremden Dinos auf Flugsaurier-Plattformen (z. B. Quetzal) zu stehen.',
    en: 'Allows unaligned dinos to stand on flyer platform saddles.',
  },
  bDisableLootCrates: {
    de: 'Deaktiviert alle Versorgungs- und Höhlen-Lootkisten.',
    en: 'Disables all supply crates and cave loot crates.',
  },
  bIncreasePvPRespawnInterval: {
    de: 'Erhöht die Respawn-Wartezeit bei wiederholten Toden im PvP.',
    en: 'Increases respawn cooldown on repeated deaths in PvP.',
  },
  IncreasePvPRespawnIntervalCheckPeriod: {
    de: 'Zeitfenster (Sek.), in dem wiederholte PvP-Tode gezählt werden.',
    en: 'Time window (seconds) in which repeated PvP deaths are tracked.',
  },
  IncreasePvPRespawnIntervalMultiplier: {
    de: 'Multiplikator für die steigende PvP-Respawn-Wartezeit.',
    en: 'Multiplier applied to the increasing PvP respawn interval.',
  },
  IncreasePvPRespawnIntervalBaseAmount: {
    de: 'Basis-Zusatzzeit (Sek.) für den erhöhten PvP-Respawn-Cooldown.',
    en: 'Base additional time (seconds) for the increased PvP respawn interval.',
  },
  bAutoPvETimer: {
    de: 'Wechselt automatisch nach Zeitplan zwischen PvP und PvE.',
    en: 'Automatically switches between PvP and PvE on a schedule.',
  },
  bAutoPvEUseSystemTime: {
    de: 'Nutzt die reale Serverzeit statt der Ingame-Zeit für den Auto-PvE-Timer.',
    en: 'Uses real server system time instead of in-game time for the Auto-PvE timer.',
  },
  AutoPvEStartTimeSeconds: {
    de: 'Startzeit für Auto-PvE in Sekunden ab Mitternacht (0–86400).',
    en: 'Start time for Auto-PvE in seconds from midnight (0–86400).',
  },
  AutoPvEStopTimeSeconds: {
    de: 'Endzeit für Auto-PvE in Sekunden ab Mitternacht (0–86400).',
    en: 'Stop time for Auto-PvE in seconds from midnight (0–86400).',
  },
  bPvEAllowTribeWar: {
    de: 'Erlaubt Stämmen im PvE, sich gegenseitig offiziell den Krieg zu erklären.',
    en: 'Allows tribes in PvE to officially declare war on each other.',
  },
  bPvEAllowTribeWarCancel: {
    de: 'Erlaubt das vorzeitige Abbrechen eines vereinbarten PvE-Stammeskriegs.',
    en: 'Allows canceling an agreed PvE tribe war early.',
  },
  MaxAlliancesPerTribe: {
    de: 'Maximale Anzahl an Allianzen, denen ein Stamm beitreten kann.',
    en: 'Maximum number of alliances a single tribe can join.',
  },
  MaxNumberOfPlayersInTribe: {
    de: 'Maximale Spielerzahl pro Stamm (0 = unbegrenzt).',
    en: 'Maximum number of players per tribe (0 = unlimited).',
  },
  FastDecayInterval: {
    de: 'Zeit (Sek.), nach der einzelne/ungestützte Strukturen (z. B. Säulen) schnell verfallen.',
    en: 'Time (seconds) after which lone/unsupported structures decay quickly.',
  },
  bAllowCustomRecipes: {
    de: 'Erlaubt Spielern das Erstellen eigener Kochrezepte.',
    en: 'Allows players to create custom cooking recipes.',
  },
  CustomRecipeEffectivenessMultiplier: {
    de: 'Multiplikator für die Wirkung (Heilung/Nahrung) eigener Rezepte.',
    en: 'Multiplier for the effectiveness of custom recipes.',
  },
  CustomRecipeSkillMultiplier: {
    de: 'Einfluss des Crafting-Skills auf die Qualität eigener Rezepte.',
    en: 'Multiplier for how much Crafting Skill improves custom recipes.',
  },
  bAllowPlatformSaddleMultiFloors: {
    de: 'Erlaubt mehrstöckige Bauten auf Dino-Plattformsätteln.',
    en: 'Allows building multiple floors on dino platform saddles.',
  },
  UseCorpseLifeSpanMultiplier: {
    de: 'Multiplikator für die Lebensdauer von Spieler- und Dino-Leichen.',
    en: 'Multiplier for how long player and dino corpses remain before decomposing.',
  },
  GlobalPoweredBatteryDurabilityDecreasePerSecond: {
    de: 'Entladegeschwindigkeit von Charge-Batterien pro Sekunde (kleiner = hält länger).',
    en: 'Drain rate of charge batteries per second (lower = lasts longer).',
  },
  OverrideMaxExperiencePointsPlayer: {
    de: 'Überschreibt das maximale Erfahrungspunkte-Limit für Spieler (0 = Standard).',
    en: 'Overrides the maximum experience points cap for players (0 = default).',
  },
  OverrideMaxExperiencePointsDino: {
    de: 'Überschreibt das maximale Erfahrungspunkte-Limit für Dinos (0 = Standard).',
    en: 'Overrides the maximum experience points cap for dinos (0 = default).',
  },
  PlayerHarvestingDamageMultiplier: {
    de: 'Multiplikator für Abbauschaden von Spielern an Ressourcen (höher = schneller abbauen).',
    en: 'Multiplier for player harvesting damage against resource nodes.',
  },
  CraftingSkillBonusMultiplier: {
    de: 'Multiplikator für den Qualitätsbonus durch Crafting Skill beim Herstellen.',
    en: 'Multiplier for the quality bonus gained from Crafting Skill.',
  },
  DinoHarvestingDamageMultiplier: {
    de: 'Multiplikator für Abbauschaden von Dinos an Ressourcen (höher = mehr/schneller).',
    en: 'Multiplier for dino harvesting damage against resource nodes.',
  },
  DinoTurretDamageMultiplier: {
    de: 'Multiplikator für Schaden von Geschütztürmen gegen Dinos.',
    en: 'Multiplier for turret damage dealt to dinos.',
  },
  WildDinoCharacterFoodDrainMultiplier: {
    de: 'Nahrungsverbrauch wilder Dinos (höher = schnelleres Zähmen durch Hunger).',
    en: 'Food drain rate of wild dinos (higher = faster taming via hunger).',
  },
  WildDinoTorporDrainMultiplier: {
    de: 'Betäubungsabbau wilder Dinos (kleiner = bleiben länger bewusstlos).',
    en: 'Torpor drain rate of wild dinos (lower = stay unconscious longer).',
  },
  TamedDinoCharacterFoodDrainMultiplier: {
    de: 'Nahrungsverbrauch gezähmter Dinos (kleiner = müssen seltener gefüttert werden).',
    en: 'Food drain rate of tamed dinos (lower = need food less often).',
  },
  TamedDinoTorporDrainMultiplier: {
    de: 'Betäubungsabbau gezähmter Dinos.',
    en: 'Torpor drain rate of tamed dinos.',
  },
  PassiveTameIntervalMultiplier: {
    de: 'Wartezeit zwischen Fütterungen beim passiven Zähmen (kleiner = schneller).',
    en: 'Interval between feedings during passive taming (lower = faster).',
  },
  ResourceNoReplenishRadiusPlayers: {
    de: 'Abstand zu Spielern, in dem Ressourcen nicht nachwachsen (kleiner = näher).',
    en: 'Radius around players where resources will not respawn.',
  },
  ResourceNoReplenishRadiusStructures: {
    de: 'Abstand zu Strukturen, in dem Ressourcen nicht nachwachsen (kleiner = näher).',
    en: 'Radius around structures where resources will not respawn.',
  },
  GlobalItemDecompositionTimeMultiplier: {
    de: 'Zeit, bis fallengelassene Gegenstände verschwinden (höher = bleiben länger liegen).',
    en: 'Multiplier for how long dropped item bags stay before despawning.',
  },
  GlobalCorpseDecompositionTimeMultiplier: {
    de: 'Zeit, bis Leichen verfallen (höher = bleiben länger liegen).',
    en: 'Multiplier for how long corpses stay before decomposing.',
  },
  CraftXPMultiplier: {
    de: 'Erfahrungspunkte-Multiplikator fürs Herstellen (Crafting).',
    en: 'Experience multiplier for crafting items.',
  },
  HarvestXPMultiplier: {
    de: 'Erfahrungspunkte-Multiplikator fürs Sammeln von Ressourcen.',
    en: 'Experience multiplier for harvesting resources.',
  },
  KillXPMultiplier: {
    de: 'Erfahrungspunkte-Multiplikator fürs Besiegen von Gegnern/Dinos.',
    en: 'Experience multiplier for kills.',
  },
  SpecialXPMultiplier: {
    de: 'Erfahrungspunkte-Multiplikator für besondere Ereignisse (z. B. Bosskämpfe, Notizen).',
    en: 'Experience multiplier for special events (e.g. bosses, explorer notes).',
  },
  PvPZoneStructureDamageMultiplier: {
    de: 'Schadensmultiplikator an Strukturen in Höhlen und speziellen Zonen (Standard = 6.0).',
    en: 'Damage multiplier for structures built in caves or special zones (default = 6.0).',
  },
  bPassiveDefensesDamageRiderlessDinos: {
    de: 'Stachelmauern schädigen auch wilde oder ungerittene Dinos.',
    en: 'Allows spike walls to damage wild or riderless dinos.',
  },
  bLimitTurretsInRange: {
    de: 'Begrenzt die maximale Anzahl an Geschütztürmen innerhalb eines Radius.',
    en: 'Limits the maximum number of turrets within a given radius.',
  },
  LimitTurretsRange: {
    de: 'Radius (Unreal-Einheiten), in dem das Geschützturm-Limit gilt (Standard = 10000).',
    en: 'Radius (Unreal units) in which the turret limit is enforced (default = 10000).',
  },
  LimitTurretsNum: {
    de: 'Maximale Anzahl erlaubter Geschütztürme innerhalb des Radius (Standard = 100).',
    en: 'Maximum number of turrets allowed within the radius (default = 100).',
  },
  bHardLimitTurretsInRange: {
    de: 'Erzwingt das Turret-Limit strikt (inkl. automatischer Deaktivierung überschüssiger Türme).',
    en: 'Strictly enforces the turret limit.',
  },
  PreventOfflinePvPConnectionInvincibleInterval: {
    de: 'Unverwundbarkeitszeit (Sek.) beim Einloggen mit Offline-Raid-Schutz.',
    en: 'Invincibility duration (seconds) upon login when offline raid protection is active.',
  },
  bDisableDinoRiding: {
    de: 'Deaktiviert das Reiten aller gezähmten Dinos.',
    en: 'Disables riding all tamed dinos.',
  },
  bDisableDinoTaming: {
    de: 'Deaktiviert das Zähmen neuer Dinos auf dem gesamten Server.',
    en: 'Disables taming new dinos across the entire server.',
  },
  bUseTameLimitForStructuresOnly: {
    de: 'Wendet das Zähmlimit nur auf Strukturen/Plattformen an.',
    en: 'Applies the tame limit only to platform structures.',
  },
  GlobalSpoilingTimeMultiplier: {
    de: 'Haltbarkeit verderblicher Gegenstände wie Fleisch/Beeren (höher = hält länger).',
    en: 'Multiplier for spoil timers on perishable items (higher = lasts longer).',
  },
  BabyImprintingStatScaleMultiplier: {
    de: 'Stärke des Werte-Bonus durch 100 % Prägung (Imprinting) bei Jungtieren.',
    en: 'Multiplier for the stat bonus granted by baby imprinting.',
  },
  BabyImprintAmountMultiplier: {
    de: 'Fortschritt pro Pflege-Aktion beim Prägen (höher = schneller 100 % Imprint).',
    en: 'Multiplier for imprint progress gained per cuddle/care action.',
  },
  MatingIntervalMultiplier: {
    de: 'Wartezeit zwischen zwei Paarungen (kleiner = können sich öfter paaren).',
    en: 'Cooldown between dino matings (lower = can mate more frequently).',
  },
  LayEggIntervalMultiplier: {
    de: 'Zeitabstand beim Eierlegen (kleiner = legen öfter Eier).',
    en: 'Interval between egg laying (lower = more frequent eggs).',
  },
  EggHatchSpeedMultiplier: {
    de: 'Geschwindigkeit beim Ausbrüten von Eiern & Trächtigkeit (höher = schneller).',
    en: 'Speed multiplier for egg incubation and gestation (higher = faster).',
  },
  BabyMatureSpeedMultiplier: {
    de: 'Wachstumsgeschwindigkeit von Dino-Babys bis zum Erwachsenen (höher = schneller).',
    en: 'Growth speed multiplier for baby dinos maturing to adults (higher = faster).',
  },
  BabyCuddleIntervalMultiplier: {
    de: 'Zeitabstand zwischen Pflege-Wünschen (Imprint) bei Babys (kleiner = kürzer).',
    en: 'Interval between baby imprint care requests (lower = more frequent).',
  },
  BabyCuddleGracePeriodMultiplier: {
    de: 'Schonfrist, bevor die Prägungsqualität bei verpasster Pflege sinkt.',
    en: 'Grace period before imprint quality starts decaying after a missed cuddle.',
  },
  BabyCuddleLoseImprintQualitySpeedMultiplier: {
    de: 'Geschwindigkeit, mit der Prägungsqualität bei Vernachlässigung verloren geht.',
    en: 'Speed at which imprint quality decreases if care is missed.',
  },
  BabyFoodConsumptionSpeedMultiplier: {
    de: 'Nahrungsverbrauch von Dino-Babys (kleiner = brauchen weniger Futter).',
    en: 'Food consumption rate of baby dinos (lower = eat less).',
  },
  SupplyCrateLootQualityMultiplier: {
    de: 'Qualität der Beute in Versorgungs- und Höhlenkisten (höher = bessere Blueprints).',
    en: 'Loot quality multiplier for supply and cave crates (higher = better loot).',
  },
  FishingLootQualityMultiplier: {
    de: 'Qualität der Beute beim Angeln (höher = bessere Belohnungen).',
    en: 'Loot quality multiplier when fishing.',
  },
  CropGrowthSpeedMultiplier: {
    de: 'Wachstumsgeschwindigkeit von Pflanzen in Beeten (höher = schneller).',
    en: 'Growth speed multiplier for crops in crop plots (higher = faster).',
  },
  PoopIntervalMultiplier: {
    de: 'Zeitabstand für Kot-Produktion (kleiner = häufiger Dünger).',
    en: 'Interval between dino/player defecation (lower = more frequent).',
  },
  CropDecaySpeedMultiplier: {
    de: 'Verfallsgeschwindigkeit von Pflanzen ohne Wasser/Dünger (kleiner = langsamer).',
    en: 'Decay speed of crops without water/fertilizer (lower = slower).',
  },
  HairGrowthSpeedMultiplier: {
    de: 'Wachstumsgeschwindigkeit von Haaren und Bart (höher = schneller).',
    en: 'Growth speed multiplier for player hair and beard.',
  },

  // === ARK: GameUserSettings.ini ([ServerSettings] & andere) ===
  DifficultyOffset: {
    de: 'Schwierigkeitsgrad der Welt (0.2–1.0; bestimmt Level-Skalierung wilder Dinos).',
    en: 'World difficulty offset (0.2–1.0; controls wild dino level scaling).',
  },
  OverrideOfficialDifficulty: {
    de: 'Legt das maximale Wild-Dino-Level direkt fest (z. B. 5.0 = Max-Level 150).',
    en: 'Directly sets max wild dino level (e.g. 5.0 = max level 150).',
  },
  TamingSpeedMultiplier: {
    de: 'Zähmgeschwindigkeit für Dinos (Standard = 1.0; höher = schneller zähmen).',
    en: 'Dino taming speed multiplier (default = 1.0; higher = faster).',
  },
  HarvestAmountMultiplier: {
    de: 'Menge der gesammelten Ressourcen pro Abbau (Standard = 1.0; höher = mehr Beute).',
    en: 'Multiplier for resources harvested per hit (default = 1.0; higher = more).',
  },
  XPMultiplier: {
    de: 'Globaler Erfahrungspunkte-Multiplikator für alle Aktionen.',
    en: 'Global experience points multiplier for all actions.',
  },
  BanListURL: {
    de: 'URL zu einer globalen/externen Bannliste.',
    en: 'URL pointing to a global/shared ban list.',
  },
  AlwaysNotifyPlayerJoined: {
    de: 'Zeigt im Chat eine Meldung an, sobald ein Spieler dem Server beitritt.',
    en: 'Displays a chat notification whenever a player joins the server.',
  },
  AlwaysNotifyPlayerLeft: {
    de: 'Zeigt im Chat eine Meldung an, sobald ein Spieler den Server verlässt.',
    en: 'Displays a chat notification whenever a player leaves the server.',
  },
  AllowCaveBuildingPVE: {
    de: 'Erlaubt das Bauen in Artefakt-Höhlen im PvE-Modus.',
    en: 'Allows building inside artifact caves in PvE mode.',
  },
  ServerPassword: {
    de: 'Passwort zum Betreten des Servers (leer = öffentlich).',
    en: 'Password required to join the server (empty = public).',
  },
  ServerAdminPassword: {
    de: 'Administrator-Passwort für Admin-Befehle und RCON.',
    en: 'Administrator password for admin commands and RCON.',
  },
  ShowMapPlayerLocation: {
    de: 'Zeigt die eigene Spielerposition als Marker auf der Karte an.',
    en: 'Shows the player’s own location marker on the map.',
  },
  GlobalVoiceChat: {
    de: 'Sprachchat ist auf der gesamten Karte hörbar (statt nur in der Nähe).',
    en: 'Voice chat can be heard across the entire map instead of proximity only.',
  },
  ProximityChat: {
    de: 'Textchat ist nur für Spieler in unmittelbarer Nähe sichtbar.',
    en: 'Text chat is only visible to nearby players.',
  },
  NoTributeDownloads: {
    de: 'Blockiert alle Charakter-, Dino- und Item-Downloads an Obelisken.',
    en: 'Blocks all survivor, dino, and item downloads from obelisks.',
  },
  AllowThirdPersonPlayer: {
    de: 'Erlaubt Spielern die Third-Person-Kameraansicht.',
    en: 'Allows players to switch to third-person camera view.',
  },
  ServerHardcore: {
    de: 'Hardcore-Modus: Charakter wird beim Tod auf Level 1 zurückgesetzt.',
    en: 'Hardcore mode: dying resets the character back to level 1.',
  },
  ServerPVE: {
    de: 'Aktiviert den PvE-Modus (Spieler können sich gegenseitig nicht angreifen).',
    en: 'Enables PvE mode (disables player-vs-player combat).',
  },
  OverrideStructurePlatformPrevention: {
    de: 'Erlaubt Geschütztürme und bestimmte Strukturen auf Plattformsätteln.',
    en: 'Allows turrets and restricted structures on platform saddles.',
  },
  PreventOfflinePvP: {
    de: 'Aktiviert Offline-Raid-Schutz für ausgeloggte Stämme.',
    en: 'Enables Offline Raid Protection (ORP) for logged-out tribes.',
  },
  PreventOfflinePvPInterval: {
    de: 'Verzögerung (Sek.) nach dem Ausloggen, bis der Offline-Raid-Schutz greift.',
    en: 'Delay (seconds) after logging out before Offline Raid Protection activates.',
  },
  AllowAnyoneBabyImprintCuddle: {
    de: 'Jedes Stammesmitglied darf ein Baby pflegen/prägen (nicht nur der Züchter).',
    en: 'Allows any tribe member to cuddle/imprint a baby, not just the claimer.',
  },
  DisableImprintDinoBuff: {
    de: 'Deaktiviert den Reiter-Schadens-/Resistenzbonus durch Imprinting.',
    en: 'Disables the rider damage/resistance bonus from dino imprinting.',
  },
  PvPDinoDecay: {
    de: 'Aktiviert automatischen Dino-Verfall bei Inaktivität im PvP.',
    en: 'Enables automatic dino decay on inactivity in PvP.',
  },
  AutoDestroyDecayedDinos: {
    de: 'Löscht verfallene Dinos automatisch statt sie nur freizugeben.',
    en: 'Automatically destroys decayed dinos instead of making them claimable.',
  },
  RandomSupplyCratePoints: {
    de: 'Spawnt Versorgungskisten an zufälligen Punkten statt festen Positionen.',
    en: 'Spawns supply crates at randomized locations.',
  },
  PreventTribeAlliances: {
    de: 'Verhindert das Gründen von Stammes-Allianzen.',
    en: 'Prevents tribes from forming alliances.',
  },
  ServerCrosshair: {
    de: 'Erlaubt Spielern die Anzeige eines Fadenkreuzes.',
    en: 'Enables the crosshair for players.',
  },
  ServerForceNoHUD: {
    de: 'Blendet das HUD für alle Spieler dauerhaft aus.',
    en: 'Forces the HUD off for all players.',
  },
  EnablePvPGamma: {
    de: 'Erlaubt Gamma-Anpassungen (Helligkeit) im PvP-Modus.',
    en: 'Allows gamma brightness adjustments in PvP mode.',
  },
  DisablePvEGamma: {
    de: 'Verbietet Gamma-Anpassungen (Helligkeit) im PvE-Modus.',
    en: 'Disables gamma brightness adjustments in PvE mode.',
  },
  DisableDinoDecayPvE: {
    de: 'Deaktiviert das Verfallen von Dinos bei langer Inaktivität im PvE.',
    en: 'Disables dino decay from inactivity in PvE mode.',
  },
  DisableStructureDecayPvE: {
    de: 'Deaktiviert das Verfallen von Strukturen bei langer Inaktivität im PvE.',
    en: 'Disables structure decay from inactivity in PvE mode.',
  },
  AdminLogging: {
    de: 'Schreibt alle ausgeführten Admin-Befehle sichtbar in den Server-Chat.',
    en: 'Logs all executed admin commands to the in-game server chat.',
  },
  RCONEnabled: {
    de: 'Aktiviert die RCON-Fernsteuerung (benötigt für Panel-Befehle & Spielerliste).',
    en: 'Enables RCON remote console (required for panel commands & player list).',
  },
  RCONPort: {
    de: 'TCP-Port für die RCON-Fernsteuerung.',
    en: 'TCP port used for RCON remote console.',
  },
  RCONServerGameLogBuffer: {
    de: 'Anzahl der zwischengespeicherten Logzeilen für RCON-Abfragen.',
    en: 'Number of game log lines buffered for RCON queries.',
  },
  DisableWeatherFog: {
    de: 'Deaktiviert dichten Nebel im Wetter-System.',
    en: 'Disables heavy fog weather effects.',
  },
  MinimumDinoReuploadInterval: {
    de: 'Wartezeit (Sek.), bevor ein heruntergeladener Dino wieder hochgeladen werden darf.',
    en: 'Cooldown (seconds) before a downloaded dino can be uploaded again.',
  },
  TheMaxStructuresInRange: {
    de: 'Maximale Anzahl an Strukturen innerhalb eines Bereichs (Standard = 10500).',
    en: 'Maximum number of structures allowed within a single area (default = 10500).',
  },
  StartTimeHour: {
    de: 'Feste Start-Uhrzeit beim Serverstart (-1 = letzte gespeicherte Zeit behalten).',
    en: 'Fixed in-game hour on server start (-1 = keep last saved time).',
  },
  OxygenSwimSpeedStatMultiplier: {
    de: 'Wie stark der Sauerstoff-Wert die Schwimmgeschwindigkeit erhöht.',
    en: 'Multiplier for how much Oxygen stat increases swimming speed.',
  },
  StructurePreventResourceRadiusMultiplier: {
    de: 'Radius um Strukturen, in dem keine Ressourcen nachspawnen.',
    en: 'Multiplier for the radius around structures blocking resource respawns.',
  },
  TribeNameChangeCooldown: {
    de: 'Wartezeit (Min.) zwischen zwei Änderungen des Stammesnamens.',
    en: 'Cooldown (minutes) between tribe name changes.',
  },
  PlatformSaddleBuildAreaBoundsMultiplier: {
    de: 'Erweitert den Baubereich auf Dino-Plattformsätteln (Standard = 1).',
    en: 'Multiplier for the buildable area on dino platform saddles (default = 1).',
  },
  AlwaysAllowStructurePickup: {
    de: 'Erlaubt das dauerhafte Aufheben von platzierten Strukturen ohne Zeitlimit.',
    en: 'Allows picking up placed structures permanently without a time limit.',
  },
  StructurePickupTimeAfterPlacement: {
    de: 'Zeitfenster (Sek.), in dem neu platzierte Strukturen wieder aufgehoben werden können.',
    en: 'Time window (seconds) after placement in which structures can be picked up.',
  },
  StructurePickupHoldDuration: {
    de: 'Haltezeit (Sek.) der Taste zum Aufheben einer Struktur.',
    en: 'Hold duration (seconds) required to pick up a structure.',
  },
  AllowHideDamageSourceFromLogs: {
    de: 'Verbirgt die genaue Schadensquelle in Stammes-Protokollen.',
    en: 'Hides the exact damage source from tribe logs.',
  },
  RaidDinoCharacterFoodDrainMultiplier: {
    de: 'Nahrungsverbrauch von Raid-Dinos (z. B. Titanosaur).',
    en: 'Food drain multiplier for raid dinos (e.g. Titanosaur).',
  },
  PvEDinoDecayPeriodMultiplier: {
    de: 'Multiplikator für die Zeitdauer bis zum Dino-Verfall im PvE.',
    en: 'Multiplier for the PvE dino decay timer.',
  },
  KickIdlePlayersPeriod: {
    de: 'Zeit (Sek.), nach der inaktive Spieler automatisch gekickt werden (3600 = 1 Std.).',
    en: 'Time (seconds) after which idle players are automatically kicked (3600 = 1h).',
  },
  PerPlatformMaxStructuresMultiplier: {
    de: 'Multiplikator für die maximale Bauteile-Anzahl auf Plattformsätteln.',
    en: 'Multiplier for maximum structures allowed on platform saddles.',
  },
  AutoSavePeriodMinutes: {
    de: 'Intervall (Min.) für automatisches Speichern der Welt.',
    en: 'Interval (minutes) between automatic world saves.',
  },
  MaxTamedDinos: {
    de: 'Maximale Gesamtanzahl gezähmter Dinos auf dem gesamten Server.',
    en: 'Maximum total number of tamed dinos allowed on the server.',
  },
  MaxPersonalTamedDinos: {
    de: 'Maximale Anzahl gezähmter Dinos pro Stamm (0 = unbegrenzt).',
    en: 'Maximum number of tamed dinos per tribe (0 = unlimited).',
  },
  ItemStackSizeMultiplier: {
    de: 'Multiplikator für maximale Stapelgrößen von Items im Inventar.',
    en: 'Multiplier for item stack sizes in inventories.',
  },
  EnableExtraStructurePreventionVolumes: {
    de: 'Aktiviert zusätzliche Bauverbotszonen (z. B. rund um wichtige Ressourcen).',
    en: 'Enables extra structure prevention zones around key resource areas.',
  },
  AllowFlyerCarryPvE: {
    de: 'Erlaubt Flugsauriern im PvE, wilde Dinos und Spieler zu tragen.',
    en: 'Allows flyers to pick up wild dinos and players in PvE mode.',
  },
  ShowFloatingDamageText: {
    de: 'Zeigt schwebende Schadenszahlen bei Treffern an.',
    en: 'Displays floating damage numbers on hit.',
  },
  ImplantSuicideCD: {
    de: 'Cooldown (Sek.) für den Selbstmord über das Spieler-Implantat (28800 = 8 Std.).',
    en: 'Cooldown (seconds) for implant suicide (28800 = 8 hours).',
  },
  PreventSpawnAnimations: {
    de: 'Überspringt die Aufwach-Animation beim erstmaligen Spawnen.',
    en: 'Skips the wake-up animation when spawning.',
  },
  CrossARKAllowForeignDinoDownloads: {
    de: 'Erlaubt den Import kartenfremder Dinos (z. B. auf Aberration).',
    en: 'Allows downloading foreign dinos not native to the map (e.g. on Aberration).',
  },
  PreventDiseases: {
    de: 'Deaktiviert Krankheiten wie Sumpffieber vollständig.',
    en: 'Completely disables diseases such as Swamp Fever.',
  },
  NonPermanentDiseases: {
    de: 'Krankheiten verschwinden beim Tod des Spielers wieder.',
    en: 'Causes diseases to be cured upon player death.',
  },
  PreventMateBoost: {
    de: 'Deaktiviert den Paarungs-Bonus (Mate Boost) zwischen Männchen und Weibchen.',
    en: 'Disables the Mate Boost bonus between male and female dinos.',
  },
  PvEAllowStructuresAtSupplyDrops: {
    de: 'Erlaubt Bauen direkt an Versorgungs-Drop-Positionen im PvE.',
    en: 'Allows building near supply drop locations in PvE.',
  },
  AllowMultipleAttachedC4: {
    de: 'Erlaubt mehrere C4-Ladungen gleichzeitig auf einem Dino.',
    en: 'Allows attaching multiple C4 charges to a single dino.',
  },
  AllowHitMarkers: {
    de: 'Zeigt Treffer-Markierungen (Hitmarker) bei Fernkampfwaffen an.',
    en: 'Shows hit markers when landing ranged attacks.',
  },
  MaxTributeItems: {
    de: 'Maximale Anzahl Items im Obelisk-/ARK-Daten-Speicher.',
    en: 'Maximum number of items stored in obelisk/ARK data.',
  },
  MaxTributeDinos: {
    de: 'Maximale Anzahl hochgeladener Dinos im Obelisk-Speicher.',
    en: 'Maximum number of uploaded dinos stored in obelisk data.',
  },
  AllowRaidDinoFeeding: {
    de: 'Erlaubt das Füttern von Raid-Dinos (z. B. Titanosaur dauerhaft behalten).',
    en: 'Allows feeding raid dinos (keeps Titanosaur permanently).',
  },
  PreventDownloadSurvivors: {
    de: 'Verbietet das Herunterladen von Charakteren von anderen Servern.',
    en: 'Prevents downloading survivors from other servers.',
  },
  PreventDownloadItems: {
    de: 'Verbietet das Herunterladen von Gegenständen aus ARK-Daten.',
    en: 'Prevents downloading items from ARK data.',
  },
  PreventDownloadDinos: {
    de: 'Verbietet das Herunterladen von Dinos aus ARK-Daten.',
    en: 'Prevents downloading dinos from ARK data.',
  },
  PreventUploadSurvivors: {
    de: 'Verbietet das Hochladen von Charakteren an Obelisken.',
    en: 'Prevents uploading survivors at obelisks.',
  },
  PreventUploadItems: {
    de: 'Verbietet das Hochladen von Gegenständen an Obelisken.',
    en: 'Prevents uploading items at obelisks.',
  },
  PreventUploadDinos: {
    de: 'Verbietet das Hochladen von Dinos an Obelisken.',
    en: 'Prevents uploading dinos at obelisks.',
  },
  NeedsPowerToActivateAquaticCompartments: {
    de: 'Unterwasser-Vakuumkammern benötigen Strom zum Aktivieren.',
    en: 'Requires power to activate underwater vacuum compartments.',
  },
  MaxTamedDinos_SoftTameLimit: {
    de: 'Weiches Zähmlimit für Dinos (bei Überschreitung startet Lösch-Countdown).',
    en: 'Soft tame limit for dinos (exceeding starts a deletion countdown).',
  },
  MaxTamedDinos_SoftTameLimit_CountdownForDeletionDuration: {
    de: 'Countdown (Sek.) bis überschüssige Dinos über dem Soft-Limit gelöscht werden (604800 = 7 Tage).',
    en: 'Countdown (seconds) before dinos over the soft limit are deleted (604800 = 7 days).',
  },
  OverrideSecondsUntilBuriedTreasureAutoReveals: {
    de: 'Zeit (Sek.), bis vergrabene Schätze automatisch sichtbar werden.',
    en: 'Time (seconds) until buried treasures automatically reveal themselves.',
  },
  ForceGachaUnhappyInCaves: {
    de: 'Macht Gachas in Höhlen unglücklich (verhindert Höhlen-Farming).',
    en: 'Forces Gachas to be unhappy inside caves.',
  },
  LimitBunkersPerTribe: {
    de: 'Begrenzt die Anzahl erlaubter Bunker pro Stamm.',
    en: 'Limits the number of bunkers allowed per tribe.',
  },
  LimitBunkersPerTribeNum: {
    de: 'Maximale Anzahl Bunker pro Stamm.',
    en: 'Maximum number of bunkers allowed per tribe.',
  },
  AllowRidingDinosInsideBunkers: {
    de: 'Erlaubt das Reiten von Dinos innerhalb von Bunkern.',
    en: 'Allows riding dinos inside bunkers.',
  },
  AllowDinoAIInsideBunkers: {
    de: 'Aktiviert Dino-KI (Bewegung/Verhalten) innerhalb von Bunkern.',
    en: 'Enables dino AI behavior inside bunkers.',
  },
  MinDistanceBetweenBunkers: {
    de: 'Mindestabstand zwischen zwei Bunkern (Unreal-Einheiten).',
    en: 'Minimum distance required between bunkers (Unreal units).',
  },
  EnemyAccessBunkerHPThreshold: {
    de: 'HP-Schwelle (0.0–1.0), ab der Gegner einen Bunker öffnen können.',
    en: 'HP threshold (0.0–1.0) below which enemies can access a bunker.',
  },
  BunkerUnderHPThresholdDmgMultiplier: {
    de: 'Schadensmultiplikator auf Bunker unterhalb der HP-Schwelle.',
    en: 'Damage multiplier for bunkers below the HP threshold.',
  },
  CryoHospitalHoursToRegenHP: {
    de: 'Stunden im Cryo-Hospital für vollständige Gesundheits-Regeneration.',
    en: 'Hours in Cryo Hospital to fully regenerate health.',
  },
  CryoHospitalHoursToRegenFood: {
    de: 'Stunden im Cryo-Hospital für vollständige Nahrungs-Regeneration.',
    en: 'Hours in Cryo Hospital to fully regenerate food.',
  },
  CryoHospitalHoursToDrainTorpor: {
    de: 'Stunden im Cryo-Hospital zum vollständigen Abbau von Betäubung.',
    en: 'Hours in Cryo Hospital to fully drain torpor.',
  },
  CryoHospitalMatingCooldownReduction: {
    de: 'Faktor zur Verkürzung des Paarungs-Cooldowns im Cryo-Hospital.',
    en: 'Multiplier reducing mating cooldown inside Cryo Hospital.',
  },
  BloodforgeReinforceExtraDurability: {
    de: 'Zusätzliche Haltbarkeit durch Bloodforge-Verstärkung.',
    en: 'Extra durability granted by Bloodforge reinforcement.',
  },
  BloodforgeReinforceResourceCostMultiplier: {
    de: 'Ressourcenkosten-Multiplikator für Bloodforge-Verstärkungen.',
    en: 'Resource cost multiplier for Bloodforge reinforcement.',
  },
  BloodforgeReinforceSpeedMultiplier: {
    de: 'Geschwindigkeitsmultiplikator für Bloodforge-Verstärkungen.',
    en: 'Speed multiplier for Bloodforge reinforcement.',
  },
  OutpostSigilRewardMultiplier: {
    de: 'Belohnungsmultiplikator für Outpost-Siegel.',
    en: 'Reward multiplier for Outpost Sigils.',
  },
  ElementalIslandShutdownFrequencyMultiplier: {
    de: 'Häufigkeitsmultiplikator für Elemental-Island-Shutdowns.',
    en: 'Frequency multiplier for Elemental Island shutdown events.',
  },
  ActiveMods: {
    de: 'Kommagetrennte Liste aktiver Mod-IDs (CurseForge / Steam).',
    en: 'Comma-separated list of active Mod IDs (CurseForge / Steam).',
  },
  Message: {
    de: 'Begrüßungsnachricht des Tages (MOTD) beim Verbinden.',
    en: 'Message of the Day (MOTD) shown when players connect.',
  },
  Duration: {
    de: 'Anzeigedauer der Begrüßungsnachricht in Sekunden.',
    en: 'Display duration of the Message of the Day in seconds.',
  },
  SessionName: {
    de: 'Sichtbarer Servername im Ingame-Serverbrowser.',
    en: 'Visible server name in the in-game server browser.',
  },
  MaxPlayers: {
    de: 'Maximale Anzahl gleichzeitiger Spieler auf dem Server.',
    en: 'Maximum number of concurrent players allowed on the server.',
  },
  'sg.ResolutionQuality': {
    de: 'Interne Auflösungsskalierung (0 = Server-Standard, auf Dedicated Servern ungenutzt).',
    en: 'Internal resolution scale (unused on headless dedicated servers).',
  },
  'sg.ViewDistanceQuality': {
    de: 'Sichtweiten-Qualitätsstufe (Client-Grafikprofil).',
    en: 'View distance quality level (client graphics preset).',
  },
  'sg.AntiAliasingQuality': {
    de: 'Kantenglättungs-Qualitätsstufe (Client-Grafikprofil).',
    en: 'Anti-aliasing quality level (client graphics preset).',
  },
  'sg.ShadowQuality': {
    de: 'Schatten-Qualitätsstufe (Client-Grafikprofil).',
    en: 'Shadow quality level (client graphics preset).',
  },
  'sg.GlobalIlluminationQuality': {
    de: 'Globale Beleuchtungs-Qualitätsstufe (Client-Grafikprofil).',
    en: 'Global illumination quality level (client graphics preset).',
  },
  'sg.ReflectionQuality': {
    de: 'Reflexions-Qualitätsstufe (Client-Grafikprofil).',
    en: 'Reflection quality level (client graphics preset).',
  },
  'sg.PostProcessQuality': {
    de: 'Nachbearbeitungs-Qualitätsstufe (Client-Grafikprofil).',
    en: 'Post-processing quality level (client graphics preset).',
  },
  'sg.TextureQuality': {
    de: 'Textur-Qualitätsstufe (Client-Grafikprofil).',
    en: 'Texture quality level (client graphics preset).',
  },
  'sg.EffectsQuality': {
    de: 'Effekt-Qualitätsstufe (Client-Grafikprofil).',
    en: 'Visual effects quality level (client graphics preset).',
  },

  // === Minecraft: server.properties ===
  'gamemode': {
    de: 'Standard-Spielmodus für neue Spieler (survival, creative, adventure, spectator).',
    en: 'Default game mode for new players (survival, creative, adventure, spectator).',
  },
  'difficulty': {
    de: 'Schwierigkeitsgrad der Welt (peaceful, easy, normal, hard).',
    en: 'World difficulty level (peaceful, easy, normal, hard).',
  },
  'max-players': {
    de: 'Maximale Anzahl gleichzeitiger Spieler auf dem Server.',
    en: 'Maximum number of players allowed online simultaneously.',
  },
  'motd': {
    de: 'Server-Beschreibung, die Spielern in der Serverliste angezeigt wird.',
    en: 'Server description displayed in the multiplayer server list.',
  },
  'pvp': {
    de: 'Erlaubt Spielern, sich gegenseitig Schaden zuzufügen.',
    en: 'Allows players to damage each other (Player vs Player).',
  },
  'online-mode': {
    de: 'Prüft Spieler-Konten über Mojang/Microsoft (aus = Cracked-Clients erlaubt).',
    en: 'Verifies player accounts with Mojang/Microsoft authentication.',
  },
  'white-list': {
    de: 'Nur Spieler auf der Whitelist dürfen den Server betreten.',
    en: 'Restricts server access to players listed on the whitelist.',
  },
  'enforce-whitelist': {
    de: 'Kickt nicht-gewlistete Spieler sofort beim Neuladen der Whitelist.',
    en: 'Immediately kicks non-whitelisted players when the whitelist is reloaded.',
  },
  'spawn-protection': {
    de: 'Radius (Blöcke) um den Spawnpunkt, in dem nur Admins bauen können (0 = aus).',
    en: 'Radius (blocks) around world spawn protected from non-OP edits (0 = off).',
  },
  'view-distance': {
    de: 'Sichtweite in Chunks, die der Server an Spieler sendet (Standard = 10).',
    en: 'View distance in chunks sent to clients (default = 10).',
  },
  'simulation-distance': {
    de: 'Simulationsreichweite in Chunks für Mobs, Redstone und Pflanzen.',
    en: 'Simulation distance in chunks for entities, redstone, and crops.',
  },
  'level-seed': {
    de: 'Startwert (Seed) für die Weltgenerierung.',
    en: 'Seed used for world generation.',
  },
  'level-name': {
    de: 'Ordnername der Welt auf dem Server (Standard = world).',
    en: 'Folder name of the world directory (default = world).',
  },
  'allow-flight': {
    de: 'Verhindert automatisches Kicken wegen Fliegens (wichtig bei Modpacks).',
    en: 'Allows flying in Survival mode without kicking (recommended for modpacks).',
  },
  'allow-nether': {
    de: 'Aktiviert die Nether-Dimension.',
    en: 'Enables the Nether dimension.',
  },
  'enable-command-block': {
    de: 'Aktiviert Befehlsblöcke (Command Blocks) auf dem Server.',
    en: 'Enables Command Blocks on the server.',
  },
  'enable-rcon': {
    de: 'Aktiviert RCON für Fernsteuerung und Live-Spielerliste im Panel.',
    en: 'Enables RCON remote access for panel commands and player list.',
  },
  'hardcore': {
    de: 'Hardcore-Modus: Spieler wechseln nach dem Tod in den Zuschauermodus.',
    en: 'Hardcore mode: players are switched to Spectator mode on death.',
  },
  'spawn-monsters': {
    de: 'Erlaubt das Spawnen feindlicher Monster.',
    en: 'Allows hostile monsters to spawn.',
  },
  'spawn-animals': {
    de: 'Erlaubt das Spawnen friedlicher Tiere.',
    en: 'Allows passive animals to spawn.',
  },
  'spawn-npcs': {
    de: 'Erlaubt das Spawnen von Dorfbewohnern.',
    en: 'Allows villagers to spawn.',
  },
  'max-world-size': {
    de: 'Maximaler Radius der Weltgrenze in Blöcken.',
    en: 'Maximum radius of the world border in blocks.',
  },
  'server-port': {
    de: 'Netzwerkport, auf dem der Server lauscht.',
    en: 'Network port the server listens on.',
  },
  'enforce-secure-profile': {
    de: 'Erfordert von Mojang signierte Chat-Schlüssel (bei manchen Mods deaktivieren).',
    en: 'Requires Mojang-signed public keys to join (disable if mods conflict).',
  },

  // === Palworld: PalWorldSettings.ini ===
  DayTimeSpeedRate: {
    de: 'Geschwindigkeit des Tag-Zyklus (kleiner = längere Tage).',
    en: 'Speed of the daytime cycle (lower = longer days).',
  },
  NightTimeSpeedRate: {
    de: 'Geschwindigkeit des Nacht-Zyklus (höher = kürzere Nächte).',
    en: 'Speed of the nighttime cycle (higher = shorter nights).',
  },
  ExpRate: {
    de: 'Erfahrungspunkte-Multiplikator.',
    en: 'Experience gain multiplier.',
  },
  PalCaptureRate: {
    de: 'Fangchance-Multiplikator für Pals (höher = leichter zu fangen).',
    en: 'Pal capture probability multiplier (higher = easier).',
  },
  PalSpawnNumRate: {
    de: 'Multiplikator für die Anzahl gleichzeitig spawnender Pals.',
    en: 'Multiplier for the number of Pals spawning.',
  },
  CollectionDropRate: {
    de: 'Multiplikator für abgebaute Ressourcen-Mengen.',
    en: 'Multiplier for harvestable resource drops.',
  },
  DeathPenalty: {
    de: 'Strafe beim Tod (None, Item, ItemAndEquipment, All).',
    en: 'Death penalty mode (None, Item, ItemAndEquipment, All).',
  },
  bEnablePlayerToPlayerDamage: {
    de: 'Erlaubt Schaden zwischen Spielern (PvP).',
    en: 'Enables player-to-player damage (PvP).',
  },
  bEnableFriendlyFire: {
    de: 'Erlaubt Schaden an Mitgliedern der eigenen Gilde.',
    en: 'Enables friendly fire within the same guild.',
  },
  bEnableInvaderEnemy: {
    de: 'Aktiviert Raid-Angriffe auf Spieler-Basen.',
    en: 'Enables raid events attacking player bases.',
  },
  BaseCampMaxNum: {
    de: 'Maximale Gesamtanzahl an Lagern auf dem Server.',
    en: 'Maximum total number of base camps on the server.',
  },
  BaseCampWorkerMaxNum: {
    de: 'Maximale Anzahl arbeitender Pals pro Lager.',
    en: 'Maximum number of worker Pals per base camp.',
  },
  PalEggDefaultHatchingTime: {
    de: 'Standard-Brutzeit für riesige Pal-Eier in Stunden (0 = sofort).',
    en: 'Default incubation time for massive Pal eggs in hours (0 = instant).',
  },
  ServerName: {
    de: 'Angezeigter Name des Servers in der Serverliste.',
    en: 'Server name displayed in the server browser.',
  },
  ServerDescription: {
    de: 'Kurzbeschreibung des Servers.',
    en: 'Short server description.',
  },
  AdminPassword: {
    de: 'Administrator-Passwort für Server-Verwaltung.',
    en: 'Administrator password for server management.',
  },
  ServerPlayerMaxNum: {
    de: 'Maximale Spieleranzahl auf dem Server.',
    en: 'Maximum number of players allowed on the server.',
  },

  // === 7 Days to Die (serverconfig.xml) ===
  ServerPort: {
    de: 'Haupt-Netzwerkport, auf dem der Server lauscht.',
    en: 'Primary network port the server listens on.',
  },
  ServerVisibility: {
    de: 'Sichtbarkeit in der Serverliste (2 = öffentlich, 1 = nur Freunde, 0 = nicht gelistet).',
    en: 'Server browser visibility (2 = public, 1 = friends only, 0 = unlisted).',
  },
  ServerDisabledNetworkProtocols: {
    de: 'Deaktivierte Netzwerkprotokolle (z. B. SteamNetworking für bessere Latenz).',
    en: 'Disabled network protocols (e.g. SteamNetworking for lower latency).',
  },
  ServerMaxPlayerCount: {
    de: 'Maximale Anzahl gleichzeitig verbundener Spieler.',
    en: 'Maximum number of concurrent players.',
  },
  ServerReservedSlots: {
    de: 'Anzahl reservierter Spielerplätze für bevorzugte Benutzer.',
    en: 'Number of reserved player slots for privileged users.',
  },
  ServerAdminSlots: {
    de: 'Zusätzliche reservierte Plätze für Administratoren selbst bei vollem Server.',
    en: 'Additional reserved slots for administrators even when the server is full.',
  },
  ServerWebsiteURL: {
    de: 'Website-URL des Servers, die in der Serverliste verlinkt wird.',
    en: 'Server website URL displayed in the server browser.',
  },
  ServerLoginConfirmationText: {
    de: 'Hinweistext/Regeln, die Spieler vor dem Beitritt bestätigen müssen.',
    en: 'Confirmation message or rules players must accept before joining.',
  },
  GameWorld: {
    de: 'Spielwelt (z. B. Navezgane, RWG für zufällige Welt oder Pregen-Karte).',
    en: 'Game world (e.g. Navezgane, RWG for random gen, or a Pregen map).',
  },
  WorldGenSeed: {
    de: 'Startwert (Seed) für die zufällige Weltgenerierung (RWG).',
    en: 'Seed string used for Random World Generation (RWG).',
  },
  WorldGenSize: {
    de: 'Kartengröße bei RWG in Blöcken (z. B. 6144, 8192 oder 10240).',
    en: 'Map size in blocks for RWG (e.g. 6144, 8192, or 10240).',
  },
  GameName: {
    de: 'Name des Spielstands (Ordnername der gespeicherten Welt).',
    en: 'Savegame name (folder name of the saved world).',
  },
  GameMode: {
    de: 'Spielmodus des Servers (z. B. GameModeSurvival).',
    en: 'Server game mode (e.g. GameModeSurvival).',
  },
  GameDifficulty: {
    de: 'Schwierigkeitsgrad (0 = Plünderer bis 5 = Wahnsinnig).',
    en: 'Difficulty level (0 = Scavenger up to 5 = Insane).',
  },
  DayNightLength: {
    de: 'Echtzeit-Dauer eines vollen In-Game-Tages in Minuten (Standard: 60).',
    en: 'Real-time duration of one full in-game day in minutes (default: 60).',
  },
  DayLightLength: {
    de: 'Anzahl In-Game-Stunden mit Tageslicht pro Tag (Standard: 18).',
    en: 'Number of in-game daylight hours per day (default: 18).',
  },
  BloodMoonFrequency: {
    de: 'Alle wie viele Tage ein Blutmond stattfindet (0 = deaktiviert).',
    en: 'How often (in days) a Blood Moon occurs (0 = disabled).',
  },
  BloodMoonRange: {
    de: 'Zufällige Abweichung in Tagen vom regulären Blutmond-Intervall.',
    en: 'Random day variance around the regular Blood Moon interval.',
  },
  BloodMoonWarning: {
    de: 'Uhrzeit (Stunde), ab der die rote Tageszahl vor dem Blutmond warnt (-1 = aus).',
    en: 'Hour at which the red day number warns of a Blood Moon (-1 = disabled).',
  },
  BloodMoonEnemyCount: {
    de: 'Maximale Anzahl gleichzeitiger Blutmond-Zombies pro Spieler.',
    en: 'Maximum simultaneous Blood Moon zombies per player.',
  },
  ZombieMove: {
    de: 'Laufgeschwindigkeit normaler Zombies tagsüber (0 = gehen bis 4 = Albtraum).',
    en: 'Movement speed of zombies during daytime (0 = walk up to 4 = nightmare).',
  },
  ZombieMoveNight: {
    de: 'Laufgeschwindigkeit normaler Zombies nachts (0–4).',
    en: 'Movement speed of zombies at night (0–4).',
  },
  ZombieFeralMove: {
    de: 'Laufgeschwindigkeit wilder (Feral) Zombies (0–4).',
    en: 'Movement speed of feral zombies (0–4).',
  },
  ZombieBMMove: {
    de: 'Laufgeschwindigkeit von Zombies während des Blutmonds (0–4).',
    en: 'Movement speed of zombies during a Blood Moon (0–4).',
  },
  LootAbundance: {
    de: 'Beute-Menge in Prozent (100 = Standard).',
    en: 'Loot abundance in percent (100 = default).',
  },
  LootRespawnDays: {
    de: 'Anzahl In-Game-Tage bis zum Respawn von Beute (-1 = deaktiviert).',
    en: 'In-game days before loot respawns (-1 = disabled).',
  },
  DropOnDeath: {
    de: 'Was beim Tod fallen gelassen wird (0 = nichts, 1 = alles, 2 = Werkzeuggürtel, 3 = Rucksack, 4 = alles löschen).',
    en: 'Items dropped on death (0 = nothing, 1 = everything, 2 = toolbelt, 3 = backpack, 4 = delete all).',
  },
  DropOnQuit: {
    de: 'Was beim Ausloggen fallen gelassen wird (0 = nichts, 1 = alles, 2 = Gürtel, 3 = Rucksack).',
    en: 'Items dropped on disconnect (0 = nothing, 1 = everything, 2 = toolbelt, 3 = backpack).',
  },
  LandClaimSize: {
    de: 'Schutzradius eines Gebietschutzblocks in Blöcken.',
    en: 'Protection size of a Land Claim Block in blocks.',
  },
  LandClaimDeadZone: {
    de: 'Mindestabstand zwischen Gebietschutzblöcken verschiedener Spieler.',
    en: 'Minimum distance between land claim blocks of different players.',
  },
  LandClaimExpiryTime: {
    de: 'Anzahl Offline-Tage, nach denen ein Gebietschutzblock verfällt.',
    en: 'Offline days before a land claim block expires.',
  },
  PlayerKillingMode: {
    de: 'PvP-Regel (0 = kein PvP, 1 = nur Verbündete, 2 = nur Fremde, 3 = alle).',
    en: 'PvP rule (0 = no killing, 1 = allies only, 2 = strangers only, 3 = everyone).',
  },
  EACEnabled: {
    de: 'Aktiviert Easy Anti-Cheat (true/false).',
    en: 'Enables Easy Anti-Cheat (true/false).',
  },
  TelnetEnabled: {
    de: 'Aktiviert die Telnet-Fernkonsole (true/false).',
    en: 'Enables the Telnet remote console (true/false).',
  },
  TelnetPort: {
    de: 'TCP-Port für die Telnet-Konsole.',
    en: 'TCP port for the Telnet console.',
  },
  TelnetPassword: {
    de: 'Passwort für die Telnet-Fernkonsole.',
    en: 'Password for the Telnet remote console.',
  },
  WebDashboardEnabled: {
    de: 'Aktiviert das eingebaute 7DtD-Web-Dashboard (true/false).',
    en: 'Enables the built-in 7DtD web dashboard (true/false).',
  },
  WebDashboardPort: {
    de: 'Port für das eingebaute Web-Dashboard.',
    en: 'Port for the built-in web dashboard.',
  },
  MaxSpawnedZombies: {
    de: 'Maximale Gesamtanzahl gleichzeitig gespawnter Zombies (beeinflusst CPU/RAM).',
    en: 'Maximum total zombies spawned at once (affects CPU/RAM).',
  },
  MaxSpawnedAnimals: {
    de: 'Maximale Gesamtanzahl gleichzeitig gespawnter Tiere.',
    en: 'Maximum total animals spawned at once.',
  },
  AirDropFrequency: {
    de: 'Intervall für Versorgungsabwürfe in In-Game-Stunden (0 = deaktiviert).',
    en: 'Supply air drop interval in in-game hours (0 = disabled).',
  },
  AirDropMarker: {
    de: 'Zeigt Versorgungsabwürfe auf der Karte und dem Kompass an.',
    en: 'Shows air drop markers on the map and compass.',
  },

  // === Enshrouded (enshrouded_server.json) ===
  saveDirectory: {
    de: 'Verzeichnis, in dem die Spielwelt gespeichert wird.',
    en: 'Directory where the savegame is stored.',
  },
  logDirectory: {
    de: 'Verzeichnis für Server-Protokolldateien.',
    en: 'Directory for server log files.',
  },
  gamePort: {
    de: 'UDP-Spielport für eingehende Spielerverbindungen.',
    en: 'UDP game port for incoming player connections.',
  },
  queryPort: {
    de: 'UDP-Query-Port für Serverlisten-Abfragen.',
    en: 'UDP query port for server browser queries.',
  },
  slotCount: {
    de: 'Maximale Anzahl gleichzeitiger Spielerplätze (bis 16).',
    en: 'Maximum number of concurrent player slots (up to 16).',
  },
  voiceChatMode: {
    de: 'Sprachchat-Modus (z. B. Proximity oder Global).',
    en: 'Voice chat mode (e.g. Proximity or Global).',
  },
  enableVoiceChat: {
    de: 'Aktiviert den integrierten Sprachchat.',
    en: 'Enables built-in voice chat.',
  },
  enableTextChat: {
    de: 'Aktiviert den integrierten Textchat.',
    en: 'Enables built-in text chat.',
  },
  gameSettingsPreset: {
    de: 'Schwierigkeits-Voreinstellung (Default, Relaxed, Hard, Survival, Custom).',
    en: 'Difficulty preset (Default, Relaxed, Hard, Survival, Custom).',
  },
  playerHealthFactor: {
    de: 'Multiplikator für die Lebenspunkte der Spieler (1.0 = Standard).',
    en: 'Player health multiplier (1.0 = default).',
  },
  playerManaFactor: {
    de: 'Multiplikator für das Mana der Spieler (1.0 = Standard).',
    en: 'Player mana multiplier (1.0 = default).',
  },
  playerStaminaFactor: {
    de: 'Multiplikator für die Ausdauer der Spieler (1.0 = Standard).',
    en: 'Player stamina multiplier (1.0 = default).',
  },
  enableDurability: {
    de: 'Aktiviert Haltbarkeitsverlust bei Waffen und Werkzeugen.',
    en: 'Enables durability loss on weapons and tools.',
  },
  enableStarvingDebuff: {
    de: 'Aktiviert Hunger-/Verhungern-Strafen.',
    en: 'Enables starvation debuffs.',
  },
  shroudTimeFactor: {
    de: 'Multiplikator für die maximale Aufenthaltsdauer im Miasma/Shroud.',
    en: 'Multiplier for maximum time spent inside the Shroud.',
  },
  tombstoneMode: {
    de: 'Was beim Tod im Grabstein landet (AddBackpackMaterials, Everything, NoTombstone).',
    en: 'What drops in the tombstone on death (AddBackpackMaterials, Everything, NoTombstone).',
  },
  miningDamageFactor: {
    de: 'Multiplikator für den Abbau-Schaden an Erzen und Gestein.',
    en: 'Multiplier for mining damage against ores and terrain.',
  },
  plantGrowthSpeedFactor: {
    de: 'Wachstumsgeschwindigkeit von angepflanzten Pflanzen.',
    en: 'Growth speed multiplier for planted crops.',
  },
  resourceDropStackAmountFactor: {
    de: 'Multiplikator für abgebaute Ressourcen-Mengen.',
    en: 'Multiplier for harvested resource amounts.',
  },
  factoryProductionSpeedFactor: {
    de: 'Produktionsgeschwindigkeit von Werkbänken und Öfen.',
    en: 'Production speed multiplier for crafting stations.',
  },
  enemyDamageFactor: {
    de: 'Multiplikator für den Schaden normaler Gegner.',
    en: 'Damage multiplier for regular enemies.',
  },
  enemyHealthFactor: {
    de: 'Multiplikator für die Lebenspunkte normaler Gegner.',
    en: 'Health multiplier for regular enemies.',
  },
  bossDamageFactor: {
    de: 'Multiplikator für den Schaden von Bossgegnern.',
    en: 'Damage multiplier for boss enemies.',
  },
  bossHealthFactor: {
    de: 'Multiplikator für die Lebenspunkte von Bossgegnern.',
    en: 'Health multiplier for boss enemies.',
  },
  dayTimeDuration: {
    de: 'Dauer des Tages in Nanosekunden/Sekunden.',
    en: 'Daytime duration.',
  },
  nightTimeDuration: {
    de: 'Dauer der Nacht in Nanosekunden/Sekunden.',
    en: 'Nighttime duration.',
  },

  // === Rust (server.cfg) ===
  'server.hostname': {
    de: 'Öffentlicher Name des Rust-Servers im Serverbrowser.',
    en: 'Public Rust server name shown in the server browser.',
  },
  'server.description': {
    de: 'Beschreibungstext des Servers im Verbindungsfenster.',
    en: 'Server description displayed in the connection dialog.',
  },
  'server.url': {
    de: 'Website- oder Discord-Link im Server-Info-Fenster.',
    en: 'Website or Discord link shown in the server info window.',
  },
  'server.headerimage': {
    de: 'URL zu einem 512×256-Bannerbild für den Rust-Serverbrowser.',
    en: 'URL to a 512×256 header banner image for the Rust server browser.',
  },
  'server.maxplayers': {
    de: 'Maximale Anzahl gleichzeitiger Spieler auf dem Rust-Server.',
    en: 'Maximum concurrent players on the Rust server.',
  },
  'server.worldsize': {
    de: 'Kartengröße in Metern (z. B. 3000–4500; größer = höherer RAM-Bedarf).',
    en: 'Map size in meters (e.g. 3000–4500; larger uses more RAM).',
  },
  'server.seed': {
    de: 'Zahlen-Seed für die prozedurale Rust-Karten-Generierung.',
    en: 'Numeric seed for procedural Rust map generation.',
  },
  'server.level': {
    de: 'Kartentyp (z. B. Procedural Map, Barren, HapisIsland).',
    en: 'Map type (e.g. Procedural Map, Barren, HapisIsland).',
  },
  'server.saveinterval': {
    de: 'Intervall für automatisches Speichern der Welt in Sekunden (Standard: 600).',
    en: 'World autosave interval in seconds (default: 600).',
  },
  'server.pve': {
    de: 'Aktiviert PvE-Modus (true = kein Spielerschaden, false = PvP).',
    en: 'Enables PvE mode (true = no player damage, false = PvP).',
  },
  'server.radiation': {
    de: 'Aktiviert Strahlung in Monumenten (true/false).',
    en: 'Enables radiation in monuments (true/false).',
  },
  'server.tickrate': {
    de: 'Server-Tickrate in Hz (Standard: 30).',
    en: 'Server tick rate in Hz (default: 30).',
  },
  'server.globalchat': {
    de: 'Aktiviert globalen Textchat für alle Spieler (true/false).',
    en: 'Enables global text chat for all players (true/false).',
  },
  'rcon.port': {
    de: 'TCP-Port für RCON-Fernverwaltung.',
    en: 'TCP port for RCON remote administration.',
  },
  'rcon.password': {
    de: 'Passwort für RCON-Fernzugriff.',
    en: 'Password for RCON remote access.',
  },
  'rcon.web': {
    de: 'Aktiviert WebRCON (1 = WebSocket-RCON, 0 = klassisches RCON).',
    en: 'Enables WebRCON (1 = WebSocket RCON, 0 = legacy RCON).',
  },
  'decay.scale': {
    de: 'Multiplikator für den Gebäude-Verfall (0 = kein Verfall, 1 = Standard).',
    en: 'Building decay rate multiplier (0 = no decay, 1 = default).',
  },
  'decay.upkeep': {
    de: 'Aktiviert Unterhaltskosten über den Werkzeugschrank (true/false).',
    en: 'Enables tool cupboard upkeep costs (true/false).',
  },
  'craft.instant': {
    de: 'Sofortiges Herstellen ohne Wartezeit (true/false).',
    en: 'Instant crafting without wait time (true/false).',
  },

  // === V Rising (ServerHostSettings.json & ServerGameSettings.json) ===
  MaxConnectedUsers: {
    de: 'Maximale Anzahl gleichzeitig verbundener Spieler.',
    en: 'Maximum number of concurrently connected players.',
  },
  MaxConnectedAdmins: {
    de: 'Zusätzliche reservierte Plätze für Administratoren.',
    en: 'Additional reserved slots for administrators.',
  },
  SaveName: {
    de: 'Ordnername des Spielstands.',
    en: 'Savegame folder name.',
  },
  ListOnMasterServer: {
    de: 'Listet den Server in der öffentlichen Steam-Serverliste.',
    en: 'Lists the server on the public Steam server browser.',
  },
  ListOnEOS: {
    de: 'Listet den Server über Epic Online Services (EOS).',
    en: 'Lists the server via Epic Online Services (EOS).',
  },
  AutoSaveCount: {
    de: 'Anzahl aufbewahrter automatischer Spielstands-Sicherungen.',
    en: 'Number of automatic save backups to retain.',
  },
  AutoSaveInterval: {
    de: 'Abstand zwischen automatischen Speicherungen in Sekunden.',
    en: 'Interval between automatic saves in seconds.',
  },
  GameModeType: {
    de: 'Spielmodus (PvP oder PvE).',
    en: 'Game mode (PvP or PvE).',
  },
  CastleDamageMode: {
    de: 'Wann Schlösser angegriffen werden dürfen (Never, Always, TimeRestricted).',
    en: 'When castles can be damaged (Never, Always, TimeRestricted).',
  },
  BloodBoundEquipment: {
    de: 'Ausrüstung bleibt beim Tod im Inventar (true/false).',
    en: 'Equipment stays in inventory on death (true/false).',
  },
  TeleportBoundItems: {
    de: 'Verhindert Teleportieren mit Ressourcen im Inventar (false = erlaubt Teleport mit allem).',
    en: 'Prevents teleporting with resource items (false = allow teleporting with everything).',
  },
  ClanSize: {
    de: 'Maximale Anzahl Mitglieder pro Clan.',
    en: 'Maximum number of members per clan.',
  },
  BloodDrainModifier: {
    de: 'Multiplikator für den Blutverlust über Zeit (niedriger = langsamer).',
    en: 'Blood drain rate multiplier (lower = slower).',
  },
  DurabilityDrainModifier: {
    de: 'Multiplikator für den Haltbarkeitsverlust von Ausrüstung (0 = kein Verschleiß).',
    en: 'Equipment durability loss multiplier (0 = no wear).',
  },
  SunDamageModifier: {
    de: 'Multiplikator für Sonnenschaden bei Vampiren.',
    en: 'Multiplier for sunlight damage taken by vampires.',
  },
  MaterialYieldModifier_Global: {
    de: 'Globaler Multiplikator für abgebaute Rohstoffe.',
    en: 'Global multiplier for harvested resource yields.',
  },
  InventoryStacksModifier: {
    de: 'Multiplikator für maximale Stapelgrößen im Inventar.',
    en: 'Multiplier for maximum inventory stack sizes.',
  },
  CraftRateModifier: {
    de: 'Multiplikator für Herstellungsgeschwindigkeit.',
    en: 'Crafting speed multiplier.',
  },
  RefinementRateModifier: {
    de: 'Multiplikator für Verarbeitungsgeschwindigkeit in Öfen/Stationen.',
    en: 'Refining speed multiplier at processing stations.',
  },
  CastleDecayRateModifier: {
    de: 'Verfallsrate unversorgter Schlösser.',
    en: 'Decay rate multiplier for decaying castles.',
  },
  CastleBloodEssenceDrainModifier: {
    de: 'Blutessenz-Verbrauch von Schlossherzen.',
    en: 'Blood essence drain rate for castle hearts.',
  },

  // === Project Zomboid (servertest.ini) ===
  PauseEmpty: {
    de: 'Pausiert die Spielzeit automatisch, wenn kein Spieler online ist.',
    en: 'Automatically pauses game time when no players are online.',
  },
  GlobalChat: {
    de: 'Aktiviert globalen Textchat auf dem gesamten Server.',
    en: 'Enables global text chat across the server.',
  },
  Open: {
    de: 'Erlaubt allen Spielern den Beitritt ohne Whitelist (true/false).',
    en: 'Allows anyone to join without being whitelisted (true/false).',
  },
  Public: {
    de: 'Zeigt den Server in der öffentlichen Serverliste an.',
    en: 'Displays the server in the public server browser.',
  },
  PublicName: {
    de: 'Öffentlicher Servername in der Serverliste.',
    en: 'Public server name shown in the server list.',
  },
  PublicDescription: {
    de: 'Öffentliche Kurzbeschreibung des Servers.',
    en: 'Public short description of the server.',
  },
  DefaultPort: {
    de: 'Standard-UDP-Spielport (Standard: 16261).',
    en: 'Default UDP game port (default: 16261).',
  },
  UDPPort: {
    de: 'Zweiter UDP-Port für direkte Spielerverbindungen (Standard: 16262).',
    en: 'Secondary UDP port for direct player connections (default: 16262).',
  },
  Mods: {
    de: 'Semikolon-getrennte Liste aktiver Mod-IDs.',
    en: 'Semicolon-separated list of active mod IDs.',
  },
  WorkshopItems: {
    de: 'Semikolon-getrennte Steam-Workshop-IDs, die automatisch geladen werden.',
    en: 'Semicolon-separated Steam Workshop IDs downloaded automatically.',
  },
  PlayerSafehouse: {
    de: 'Erlaubt Spielern, Gebäude als sicheres Versteck (Safehouse) zu beanspruchen.',
    en: 'Allows players to claim buildings as safehouses.',
  },
  AdminSafehouse: {
    de: 'Nur Administratoren dürfen Safehouses zuweisen.',
    en: 'Only administrators can assign safehouses.',
  },
  HoursForLootRespawn: {
    de: 'In-Game-Stunden ohne Spielerbesuch, bis Beute neu spawnt (0 = deaktiviert).',
    en: 'In-game hours without player visits before loot respawns (0 = disabled).',
  },
  SaveWorldEveryMinutes: {
    de: 'Intervall in Minuten zum automatischen Speichern geladener Chunks (0 = aus).',
    en: 'Interval in minutes to autosave loaded chunks (0 = disabled).',
  },
  BackupsCount: {
    de: 'Anzahl aufbewahrter automatischer Zomboid-Backups.',
    en: 'Number of automatic Zomboid backups to keep.',
  },
  BackupsPeriod: {
    de: 'Intervall in Minuten für automatische Backups (0 = nur beim Start).',
    en: 'Interval in minutes for automatic backups (0 = on start only).',
  },
  VoiceEnable: {
    de: 'Aktiviert den In-Game-Sprachchat (VoIP).',
    en: 'Enables in-game voice chat (VoIP).',
  },

  // === Factorio (server-settings.json) ===
  game_password: {
    de: 'Passwort zum Betreten des Factorio-Servers (leer = öffentlich).',
    en: 'Password required to join the Factorio server (empty = public).',
  },
  require_user_verification: {
    de: 'Erfordert ein gültiges Factorio-Konto zum Verbinden (true/false).',
    en: 'Requires a valid Factorio account to connect (true/false).',
  },
  max_upload_in_kilobytes_per_second: {
    de: 'Maximale Upload-Bandbreite für Karten-Downloads in KB/s (0 = unbegrenzt).',
    en: 'Maximum upload bandwidth for map downloads in KB/s (0 = unlimited).',
  },
  allow_commands: {
    de: 'Erlaubt Lua-Befehle in der Konsole (true, false, admins-only).',
    en: 'Allows Lua commands in console (true, false, admins-only).',
  },
  autosave_interval: {
    de: 'Autosave-Intervall in Minuten.',
    en: 'Autosave interval in minutes.',
  },
  autosave_slots: {
    de: 'Anzahl rotierender Autosave-Dateien.',
    en: 'Number of rotating autosave slots.',
  },
  afk_autokick_interval: {
    de: 'Trennt inaktive Spieler nach X Minuten (0 = deaktiviert).',
    en: 'Kicks idle players after X minutes (0 = disabled).',
  },
  auto_pause: {
    de: 'Pausiert das Spiel automatisch, wenn kein Spieler verbunden ist.',
    en: 'Automatically pauses the game when no players are connected.',
  },
  only_admins_can_pause_the_game: {
    de: 'Nur Administratoren dürfen das Spiel manuell pausieren.',
    en: 'Only administrators can manually pause the game.',
  },
  non_blocking_saving: {
    de: 'Speichert unter Linux asynchron im Hintergrund ohne Ruckler (experimentell).',
    en: 'Saves asynchronously in the background on Linux without pauses (experimental).',
  },

  // === Velocity Proxy (velocity.toml) ===
  bind: {
    de: 'IP-Adresse und Port, auf dem der Velocity-Proxy lauscht (z. B. 0.0.0.0:25577).',
    en: 'IP address and port the Velocity proxy binds to (e.g. 0.0.0.0:25577).',
  },
  'show-max-players': {
    de: 'Angezeigte maximale Spielerzahl in der Serverliste (nur Anzeige).',
    en: 'Maximum player count displayed in the server list (cosmetic only).',
  },
  'player-info-forwarding-mode': {
    de: 'Weiterleitung von Spieler-UUIDs & Skins an Backend-Server (modern, bungeeguard, legacy, none).',
    en: 'How player UUIDs and skins are forwarded to backend servers (modern, bungeeguard, legacy, none).',
  },
  'forwarding-secret-file': {
    de: 'Pfad zur Datei mit dem geheimen Forwarding-Schlüssel für Paper/Purpur.',
    en: 'Path to the file containing the modern forwarding secret for Paper/Purpur.',
  },
  'kick-existing-players': {
    de: 'Trennt eine bestehende Verbindung, wenn derselbe Spieler sich neu anmeldet.',
    en: 'Disconnects an existing session if the same player logs in again.',
  },
  'ping-passthrough': {
    de: 'Leitet Serverlisten-Ping (MOTD/Spielerzahl) an den Backend-Server durch (disabled, mods, description, all).',
    en: 'Passes server list ping (MOTD/players) through to backend server (disabled, mods, description, all).',
  },
  'compression-threshold': {
    de: 'Paketgröße in Bytes, ab der Netzwerkdaten komprimiert werden (-1 = aus, Standard: 256).',
    en: 'Packet size in bytes above which network traffic is compressed (-1 = off, default: 256).',
  },
  'login-ratelimit': {
    de: 'Mindestabstand in Millisekunden zwischen zwei Logins derselben IP.',
    en: 'Minimum delay in milliseconds between logins from the same IP.',
  },
  'tcp-fast-open': {
    de: 'Aktiviert TCP Fast Open (Linux) für schnellere Verbindungen.',
    en: 'Enables TCP Fast Open (Linux) for faster connection setup.',
  },

  // === TeamSpeak 3 & Mumble (ts3server.ini / murmur.ini) ===
  default_voice_port: {
    de: 'Standard-UDP-Port für TeamSpeak-Sprachverbindungen (Standard: 9987).',
    en: 'Default UDP port for TeamSpeak voice connections (default: 9987).',
  },
  filetransfer_port: {
    de: 'TCP-Port für TeamSpeak-Dateitransfers (Standard: 30033).',
    en: 'TCP port for TeamSpeak file transfers (default: 30033).',
  },
  query_port: {
    de: 'TCP-Port für ServerQuery-Verwaltung (Standard: 10011).',
    en: 'TCP port for ServerQuery administration (default: 10011).',
  },
  query_ssh_port: {
    de: 'SSH-Port für verschlüsseltes ServerQuery (Standard: 10022).',
    en: 'SSH port for encrypted ServerQuery (default: 10022).',
  },
  welcometext: {
    de: 'Willkommensnachricht (HTML erlaubt) beim Betreten des Mumble-Servers.',
    en: 'Welcome message (HTML supported) shown when joining the Mumble server.',
  },
  serverpassword: {
    de: 'Passwort zum Betreten des Sprachservers (leer = öffentlich).',
    en: 'Password required to join the voice server (empty = public).',
  },
  bandwidth: {
    de: 'Maximale Sprach-Bitrate pro Benutzer in Bit/s (z. B. 72000).',
    en: 'Maximum voice bitrate per user in bits/s (e.g. 72000).',
  },
  users: {
    de: 'Maximale Anzahl gleichzeitig verbundener Benutzer.',
    en: 'Maximum number of concurrently connected users.',
  },
  autobanAttempts: {
    de: 'Anzahl fehlerhafter Verbindungsversuche vor automatischem IP-Bann.',
    en: 'Number of failed connection attempts before automatic IP ban.',
  },

  // === Source / CS2 / GMod / L4D2 (server.cfg) ===
  hostname: {
    de: 'Öffentlicher Name des Servers im Serverbrowser.',
    en: 'Public server name displayed in the server browser.',
  },
  sv_password: {
    de: 'Server-Passwort zum Beitreten (leer = öffentlich).',
    en: 'Server join password (empty = public).',
  },
  rcon_password: {
    de: 'Passwort für die RCON-Fernkonsole.',
    en: 'Password for RCON remote console access.',
  },
  sv_lan: {
    de: 'Nur im lokalen Netzwerk erreichbar (1 = LAN-Modus, 0 = Internet).',
    en: 'Restrict server to local network only (1 = LAN mode, 0 = Internet).',
  },
  sv_cheats: {
    de: 'Erlaubt Entwickler-/Cheat-Befehle auf dem Server (1 = an, 0 = aus).',
    en: 'Allows developer/cheat commands on the server (1 = on, 0 = off).',
  },
  sv_pure: {
    de: 'Prüft Client-Dateien gegen Manipulation (0 = aus, 1 = Whitelist, 2 = strikt).',
    en: 'Enforces client file consistency (0 = off, 1 = whitelist, 2 = strict).',
  },
  sv_downloadurl: {
    de: 'HTTP-FastDL-URL zum schnellen Herunterladen von Custom-Maps und Mods.',
    en: 'HTTP FastDL URL for fast downloads of custom maps and assets.',
  },
  sv_voiceenable: {
    de: 'Aktiviert den In-Game-Sprachchat (1 = an, 0 = aus).',
    en: 'Enables in-game voice chat (1 = on, 0 = off).',
  },
  sv_alltalk: {
    de: 'Erlaubt Sprachchat zwischen beiden Teams (1 = an, 0 = nur eigenes Team).',
    en: 'Allows voice chat between both teams (1 = on, 0 = team only).',
  },
  mp_timelimit: {
    de: 'Maximale Dauer einer Karte in Minuten (0 = unbegrenzt).',
    en: 'Maximum map duration in minutes (0 = unlimited).',
  },
  mp_maxrounds: {
    de: 'Maximale Rundenanzahl pro Karte.',
    en: 'Maximum number of rounds per map.',
  },
  mp_roundtime: {
    de: 'Dauer einer einzelnen Runde in Minuten.',
    en: 'Duration of a single round in minutes.',
  },
  mp_freezetime: {
    de: 'Kauf-/Wartezeit zu Rundenbeginn in Sekunden.',
    en: 'Freeze/buy time at the start of each round in seconds.',
  },
  mp_friendlyfire: {
    de: 'Schaden an eigenen Teammitgliedern erlauben (1 = an, 0 = aus).',
    en: 'Enable friendly fire against teammates (1 = on, 0 = off).',
  },
  mp_autoteambalance: {
    de: 'Gleicht unausgeglichene Teams automatisch aus (1 = an, 0 = aus).',
    en: 'Automatically balances uneven teams (1 = on, 0 = off).',
  },
  bot_quota: {
    de: 'Anzahl automatisch aufgefüllter Bots auf dem Server (0 = keine Bots).',
    en: 'Number of bots maintained on the server (0 = no bots).',
  },
  sbox_godmode: {
    de: 'Garry’s Mod: Unverwundbarkeit für alle Spieler (1 = an, 0 = aus).',
    en: "Garry's Mod: Invulnerability for all players (1 = on, 0 = off).",
  },
  sbox_noclip: {
    de: 'Garry’s Mod: Erlaubt Fliegen durch Wände (Noclip) (1 = an, 0 = aus).',
    en: "Garry's Mod: Allows players to noclip through walls (1 = on, 0 = off).",
  },
  sbox_maxprops: {
    de: 'Garry’s Mod: Maximale Anzahl platzierbarer Props pro Spieler.',
    en: "Garry's Mod: Maximum number of props per player.",
  },

  // === Vintage Story (serverconfig.json) ===
  WelcomeMessage: {
    de: 'Begrüßungsnachricht beim Betreten des Servers.',
    en: 'Welcome message shown when joining the server.',
  },
  AdvertiseServer: {
    de: 'Listet den Server im öffentlichen Vintage-Story-Serverbrowser.',
    en: 'Lists the server in the public Vintage Story server browser.',
  },
  MaxClients: {
    de: 'Maximale Anzahl gleichzeitig verbundener Spieler.',
    en: 'Maximum number of concurrently connected players.',
  },
  MaxChunkRadius: {
    de: 'Maximale Sichtweite in Chunks, die der Server an Clients sendet.',
    en: 'Maximum view distance in chunks sent to clients.',
  },
  AllowPvP: {
    de: 'Erlaubt Kampf zwischen Spielern (PvP).',
    en: 'Allows player-versus-player combat (PvP).',
  },
  AllowFireSpread: {
    de: 'Erlaubt die Ausbreitung von Feuer in der Welt.',
    en: 'Allows fire to spread in the world.',
  },
  AllowFallingBlocks: {
    de: 'Aktiviert Schwerkraft für instabile Blöcke (Sand, Kies, Erde).',
    en: 'Enables gravity for unstable blocks (sand, gravel, soil).',
  },
  VerifyPlayerAuth: {
    de: 'Prüft Spieler-Konten über die offiziellen Vintage-Story-Auth-Server.',
    en: 'Verifies player accounts against official Vintage Story auth servers.',
  },

  // === Terraria (serverconfig.txt) ===
  autocreate: {
    de: 'Erstellt automatisch eine neue Welt falls keine existiert (1 = klein, 2 = mittel, 3 = groß).',
    en: 'Automatically creates a new world if missing (1 = small, 2 = medium, 3 = large).',
  },
  worldname: {
    de: 'Name der automatisch erstellten Spielwelt.',
    en: 'Name of the auto-created game world.',
  },
  secure: {
    de: 'Aktiviert zusätzlichen Anti-Cheat-Schutz (1 = an, 0 = aus).',
    en: 'Enables extra anti-cheat protection (1 = on, 0 = off).',
  },
  npcstream: {
    de: 'Reduziert Bandbreite durch selteneres NPC-Sync-Intervall (höher = weniger Traffic).',
    en: 'Reduces bandwidth by skipping NPC sync packets (higher = less traffic).',
  },

  // === Arma Reforger (config.json) ===
  scenarioId: {
    de: 'ID des geladenen Szenarios / der Mission (z. B. Conflict Everon).',
    en: 'ID of the loaded scenario / mission (e.g. Conflict Everon).',
  },
  crossPlatform: {
    de: 'Erlaubt Crossplay zwischen PC, Xbox und PlayStation.',
    en: 'Enables crossplay between PC, Xbox, and PlayStation.',
  },
  battleEye: {
    de: 'Aktiviert BattlEye Anti-Cheat (true/false).',
    en: 'Enables BattlEye Anti-Cheat (true/false).',
  },
  thirdPersonView: {
    de: 'Erlaubt die Third-Person-Kamera (true/false).',
    en: 'Allows third-person camera view (true/false).',
  },
  serverMaxViewDistance: {
    de: 'Maximale Sichtweite auf dem Server in Metern.',
    en: 'Maximum view distance on the server in meters.',
  },

  // === ARK: Weitere GameUserSettings.ini & Game.ini Optionen ===
  DinoDamageMultiplier: {
    de: 'Schadens-Multiplikator für wilde und gezähmte Dinosaurier (1.0 = Standard).',
    en: 'Damage multiplier for wild and tamed dinosaurs (1.0 = default).',
  },
  DayCycleSpeedScale: {
    de: 'Geschwindigkeit des gesamten Tag-/Nacht-Zyklus (höher = Tage vergehen schneller).',
    en: 'Speed scale of the overall day/night cycle (higher = faster days).',
  },
  DayTimeSpeedScale: {
    de: 'Geschwindigkeit, mit der die Tageszeit vergeht (niedriger = längerer Tag).',
    en: 'Speed at which daytime passes (lower = longer day).',
  },
  NightTimeSpeedScale: {
    de: 'Geschwindigkeit, mit der die Nacht vergeht (höher = kürzere Nacht).',
    en: 'Speed at which nighttime passes (higher = shorter night).',
  },
  DinoCountMultiplier: {
    de: 'Multiplikator für die Anzahl gleichzeitig gespawnter wilder Dinos.',
    en: 'Multiplier for the number of wild dinosaurs spawned on the map.',
  },
  DinoCharacterFoodDrainMultiplier: {
    de: 'Geschwindigkeit, mit der Dinos Nahrung verbrauchen (höher = schnelleres Zähmen, aber mehr Futterbedarf).',
    en: 'Rate at which dinosaurs consume food (higher = faster taming but more food needed).',
  },
  DinoCharacterStaminaDrainMultiplier: {
    de: 'Multiplikator für den Ausdauerverbrauch von Dinos (niedriger = mehr Ausdauer).',
    en: 'Stamina drain multiplier for dinosaurs (lower = more stamina).',
  },
  DinoCharacterHealthRecoveryMultiplier: {
    de: 'Multiplikator für die Lebensregeneration von Dinos.',
    en: 'Health regeneration multiplier for dinosaurs.',
  },
  DinoResistanceMultiplier: {
    de: 'Schadensresistenz von Dinos (niedriger = Dinos erhalten weniger Schaden).',
    en: 'Damage resistance for dinosaurs (lower = dinos take less damage).',
  },
  PlayerDamageMultiplier: {
    de: 'Schadens-Multiplikator für Spieler-Angriffe (1.0 = Standard).',
    en: 'Damage multiplier for player attacks (1.0 = default).',
  },
  PlayerResistanceMultiplier: {
    de: 'Schadensresistenz von Spielern (niedriger = Spieler erhalten weniger Schaden).',
    en: 'Damage resistance for players (lower = players take less damage).',
  },
  PlayerCharacterWaterDrainMultiplier: {
    de: 'Multiplikator für den Wasserverbrauch der Spieler (niedriger = langsamer Durst).',
    en: 'Water drain multiplier for players (lower = slower thirst).',
  },
  PlayerCharacterFoodDrainMultiplier: {
    de: 'Multiplikator für den Nahrungsverbrauch der Spieler (niedriger = langsamer Hunger).',
    en: 'Food drain multiplier for players (lower = slower hunger).',
  },
  PlayerCharacterStaminaDrainMultiplier: {
    de: 'Multiplikator für den Ausdauerverbrauch der Spieler.',
    en: 'Stamina drain multiplier for players.',
  },
  PlayerCharacterHealthRecoveryMultiplier: {
    de: 'Multiplikator für die Lebensregeneration der Spieler.',
    en: 'Health regeneration multiplier for players.',
  },
  StructureDamageMultiplier: {
    de: 'Schadens-Multiplikator für Verteidigungsstrukturen (z. B. Geschütze, Stacheln).',
    en: 'Damage multiplier for defensive structures (e.g. turrets, spikes).',
  },
  StructureResistanceMultiplier: {
    de: 'Schadensresistenz von Gebäuden (niedriger = Strukturen halten mehr aus; 0 = unzerstörbar).',
    en: 'Structure damage resistance (lower = tougher buildings; 0 = indestructible).',
  },
  HarvestHealthMultiplier: {
    de: 'Haltbarkeit von Ressourcen-Knoten wie Bäumen und Felsen (höher = öfter abbaubar).',
    en: 'Health of resource nodes like trees and rocks (higher = more hits before breaking).',
  },
  ResourcesRespawnPeriodMultiplier: {
    de: 'Multiplikator für die Respawn-Zeit von Ressourcen (niedriger = schnelleres Nachwachsen).',
    en: 'Respawn time multiplier for resources (lower = faster respawn).',
  },
  AllowCaveBuildingPvP: {
    de: 'Erlaubt das Bauen innerhalb von Höhlen im PvP-Modus.',
    en: 'Allows building inside caves in PvP mode.',
  },
  PvEStructureDecayPeriodMultiplier: {
    de: 'Multiplikator für die Verfallszeit von Strukturen im PvE (höher = hält länger).',
    en: 'Multiplier for PvE structure decay period (higher = lasts longer).',
  },
  MaxPlatformSaddleStructureLimit: {
    de: 'Maximale Gesamtanzahl an Strukturen auf allen Plattform-Sätteln zusammen.',
    en: 'Maximum total structures allowed across all platform saddles.',
  },
  TribeLogDestroyedEnemyStructures: {
    de: 'Protokolliert zerstörte gegnerische Strukturen im Stamm-Log.',
    en: 'Logs destroyed enemy structures in the Tribe Log.',
  },
  AllowCrateSpawnsOnTopOfStructures: {
    de: 'Erlaubt Versorgungs-Lootkisten, auch auf Spieler-Strukturen zu erscheinen.',
    en: 'Allows supply crates to spawn on top of player structures.',
  },
  ForceAllStructureLocking: {
    de: 'Erzwingt automatisches Abschließen aller Kisten, Werkbänke und Türen.',
    en: 'Forces automatic locking on all containers, crafting stations, and doors.',
  },
  AutoDestroyOldStructuresMultiplier: {
    de: 'Zerstört verfallene Strukturen automatisch nach Ablauf des Multiplikators (0 = deaktiviert).',
    en: 'Automatically destroys decayed structures after multiplier expires (0 = disabled).',
  },
  DestroyUnconnectedWaterPipes: {
    de: 'Entfernt automatisch unverbundene Wasserleitungen nach 2 Tagen.',
    en: 'Automatically destroys unconnected water pipes after 2 days.',
  },
  ClampResourceHarvestDamage: {
    de: 'Begrenzt den maximalen Abbau-Schaden gegen Ressourcen-Knoten für bessere Server-Performance.',
    en: 'Clamps maximum harvest damage against resource nodes for better server performance.',
  },
  UseOptimizedHarvestingHealth: {
    de: 'Aktiviert optimierte Ressourcen-Berechnung zur Entlastung der Server-CPU.',
    en: 'Enables optimized harvesting health calculation to reduce server CPU load.',
  },
  ActiveEvent: {
    de: 'Aktives saisonales ARK-Event (z. B. None, Summer, FearEvolved, WinterWonderland).',
    en: 'Active seasonal ARK event (e.g. None, Summer, FearEvolved, WinterWonderland).',
  },
  MatingSpeedMultiplier: {
    de: 'Multiplikator für die Geschwindigkeit des Paarungsvorgangs (höher = schneller).',
    en: 'Multiplier for dino mating progress speed (higher = faster).',
  },
  GenericXPMultiplier: {
    de: 'Multiplikator für passive/allgemeine Erfahrungspunkte über Zeit.',
    en: 'Multiplier for passive/generic XP gained over time.',
  },
  FuelConsumptionIntervalMultiplier: {
    de: 'Brennzeit-Multiplikator für Treibstoff wie Benzin, Holz und Sparkpowder (höher = brennt länger).',
    en: 'Fuel burn duration multiplier for gasoline, wood, and sparkpowder (higher = lasts longer).',
  },
  StructureDamageRepairCooldown: {
    de: 'Wartezeit in Sekunden nach Schaden, bevor eine Struktur repariert werden kann (0 = sofort).',
    en: 'Cooldown in seconds after taking damage before a structure can be repaired (0 = instant).',
  },
  bUseSingleplayerSettings: {
    de: 'Aktiviert die vereinfachten Einzelspieler-Multiplikatoren (Zähmen, Zucht, Boss-Balance).',
    en: 'Enables simplified Singleplayer preset multipliers (taming, breeding, boss balance).',
  },
};

// Normalisierte Lookup-Tabelle (kleingeschrieben) fuer schnellen, case-insensitiven Zugriff
const NORMALIZED_DESCRIPTIONS: Record<string, LocalizedDesc> = {};
for (const [k, v] of Object.entries(RAW_DESCRIPTIONS)) {
  NORMALIZED_DESCRIPTIONS[k.toLowerCase()] = v;
}

/**
 * Liefert eine lokalisierte Beschreibung (DE oder EN) fuer einen Konfigurationsschluessel,
 * inklusive dynamischer Erkennung von ARK PerLevelStatsMultiplier_*[0..11]-Eintraegen
 * sowie verschachtelten JSON/TOML-Schluesseln (z. B. game.maxPlayers).
 */
export function getConfigDescription(key: string, lang: ConfigLang): string | undefined {
  const trimmed = key.trim();
  const exact = NORMALIZED_DESCRIPTIONS[trimmed.toLowerCase()];
  if (exact) return exact[lang];

  // Fallback fuer verschachtelte Pfade wie "game.maxPlayers" oder "advanced.compression-threshold"
  if (trimmed.includes('.')) {
    const leaf = trimmed.split('.').pop()?.trim().toLowerCase();
    if (leaf && NORMALIZED_DESCRIPTIONS[leaf]) {
      return NORMALIZED_DESCRIPTIONS[leaf][lang];
    }
  }

  // Dynamisch: ARK PerLevelStatsMultiplier_*(Index)
  const arkStat = /^PerLevelStatsMultiplier_(Player|DinoWild|DinoTamed|DinoTamed_Add|DinoTamed_Affinity)\[(\d+)\]$/i.exec(
    trimmed,
  );
  if (arkStat) {
    const scope = arkStat[1]!.toLowerCase();
    const stat = ARK_STAT_NAMES[arkStat[2]!];
    const statLabel = stat ? stat[lang] : `Stat #${arkStat[2]}`;
    if (lang === 'de') {
      if (scope === 'player') return `Spieler: ${statLabel} pro Level-Up (Standard = 1.0)`;
      if (scope === 'dinowild') return `Wilde Dinos: ${statLabel} pro Level (Standard = 1.0)`;
      if (scope === 'dinotamed') return `Gezähmte Dinos: ${statLabel} pro Level-Up (Standard = 1.0)`;
      if (scope === 'dinotamed_add') return `Gezähmte Dinos: Basis-Bonus für ${statLabel} nach dem Zähmen (Standard = 1.0)`;
      if (scope === 'dinotamed_affinity') return `Gezähmte Dinos: Affinitäts-/Zähm-Effektivitäts-Bonus für ${statLabel} (Standard = 1.0)`;
    } else {
      if (scope === 'player') return `Player: ${statLabel} per level-up (default = 1.0)`;
      if (scope === 'dinowild') return `Wild Dinos: ${statLabel} per level (default = 1.0)`;
      if (scope === 'dinotamed') return `Tamed Dinos: ${statLabel} per level-up (default = 1.0)`;
      if (scope === 'dinotamed_add') return `Tamed Dinos: Base ${statLabel} bonus after taming (default = 1.0)`;
      if (scope === 'dinotamed_affinity') return `Tamed Dinos: Affinity / taming effectiveness bonus for ${statLabel} (default = 1.0)`;
    }
  }

  return undefined;
}
