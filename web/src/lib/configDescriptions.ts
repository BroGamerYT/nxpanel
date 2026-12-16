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
};

// Normalisierte Lookup-Tabelle (kleingeschrieben) fuer schnellen, case-insensitiven Zugriff
const NORMALIZED_DESCRIPTIONS: Record<string, LocalizedDesc> = {};
for (const [k, v] of Object.entries(RAW_DESCRIPTIONS)) {
  NORMALIZED_DESCRIPTIONS[k.toLowerCase()] = v;
}

/**
 * Liefert eine lokalisierte Beschreibung (DE oder EN) fuer einen Konfigurationsschluessel,
 * inklusive dynamischer Erkennung von ARK PerLevelStatsMultiplier_*[0..11]-Eintraegen.
 */
export function getConfigDescription(key: string, lang: ConfigLang): string | undefined {
  const trimmed = key.trim();
  const exact = NORMALIZED_DESCRIPTIONS[trimmed.toLowerCase()];
  if (exact) return exact[lang];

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
