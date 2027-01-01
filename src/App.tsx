import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type MouseEvent as ReactMouseEvent } from 'react'
import {
  Activity, ArrowUpRight, CalendarDays, Check, ChevronDown, Flag,
  Gauge, LogIn, LogOut, Menu, Plus, Shield, Trash2, Trophy,
  Users, X, Zap, ImagePlus, UserRound, UserPlus, UserMinus, Heart, Star, ThumbsUp, BarChart3, MessageSquare, Send,
  MapPin, AlertTriangle, ArrowLeftRight, Route, Instagram, FileUp, FileText, Images, Video, UploadCloud, Newspaper, Megaphone, Pencil, Clock3,
  ClipboardCheck, Download, ShieldCheck, Search
} from 'lucide-react'
import { supabase } from './lib/supabase'
import { parseLapTimePdf, sha256File, type ParsedLapTimeRow } from './lib/laptimePdf'
import type { Json } from './types/database.types'

type Driver = {
  id: string
  full_name: string
  kart_number: string
  team_id: string | null
  points: number
  wins: number
  active: boolean
  photo_url: string | null
  nickname: string | null
  bio: string | null
  instagram_handle: string | null
  profile_updated_at: string | null
  // Optional until the championship team confirms each driver's nationality.
  nationality_code?: string | null
}
type Team = { id: string; name: string; color: string; image_url: string | null; icon_url: string | null }
type Round = {
  id: string
  round_number: number
  title: string
  race_date: string | null
  venue: string | null
  status: 'upcoming' | 'completed' | 'postponed' | string
  circuit_image_url: string | null
  circuit_path: CircuitPathPoint[]
}
type CircuitPathPoint = { x: number; y: number }
type CircuitAnnotationType = 'incident' | 'speed' | 'overtake' | 'braking' | 'racing_line'
type CircuitAnnotation = {
  id: string
  round_id: string
  driver_id: string
  annotation_type: CircuitAnnotationType
  x_pct: number
  y_pct: number
  description: string
  speed_kmh: number | null
  created_at: string
}
type RaceSession = {
  id: string
  round_id: string
  session_name: string
  session_kind: 'practice' | 'qualifying' | 'race' | 'time_trial' | 'other' | string
  report_title: string | null
  report_file_name: string
  report_storage_path: string
  report_sha256: string
  imported_at: string
}
type RaceResult = {
  id: string
  session_id: string
  driver_id: string
  position: number
  is_classified: boolean
  reported_kart_number: string
  reported_driver_name: string
  best_lap_number: number | null
  best_lap_ms: number
  laps_completed: number
  total_time_ms: number | null
  gap_to_leader_ms: number | null
  gap_to_next_ms: number | null
  average_speed_kmh: number | string | null
}
type RaceImportRow = ParsedLapTimeRow & { driverId: string }
type RaceMetric = 'best_lap' | 'average_speed' | 'position'
type DriverComparisonStats = { starts: number; wins: number; podiums: number; poles: number; fastestLaps: number; totalLaps: number; bestLap: number | null; averageSpeed: number | null; averageFinish: number | null }

function formatLapTime(ms: number | null | undefined) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
  const minutes = Math.floor(ms / 60000)
  const seconds = Math.floor((ms % 60000) / 1000)
  const milliseconds = Math.round(ms % 1000)
  return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0') + '.' + String(milliseconds).padStart(3, '0')
}

function getRaceMetricValue(result: RaceResult, metric: RaceMetric): number | null {
  if (metric === 'best_lap') return Number.isFinite(result.best_lap_ms) ? result.best_lap_ms : null
  if (metric === 'position') return result.is_classified && Number.isFinite(result.position) ? result.position : null
  const speed = result.average_speed_kmh === null ? null : Number(result.average_speed_kmh)
  return speed !== null && Number.isFinite(speed) && speed > 0 ? speed : null
}

function formatRaceMetricValue(value: number, metric: RaceMetric) {
  if (metric === 'best_lap') return formatLapTime(value)
  if (metric === 'position') return 'P' + Math.round(value)
  return value.toFixed(1).replace('.', ',') + ' km/h'
}

function getSessionKindLabel(kind: string) {
  const labels: Record<string, string> = {
    practice: 'TREINO',
    qualifying: 'CLASSIFICAÇÃO',
    race: 'CORRIDA',
    time_trial: 'TOMADA DE TEMPO',
    other: 'SESSÃO',
  }
  return labels[kind] || 'SESSÃO'
}

function formatRaceGap(milliseconds: number | null | undefined) {
  if (milliseconds === null || milliseconds === undefined || !Number.isFinite(milliseconds)) return '—'
  if (milliseconds === 0) return 'LÍDER'
  return '+' + (milliseconds / 1000).toFixed(3).replace('.', ',') + 's'
}

function normalizeDriverMatch(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

function getDriverComparisonStats(driverId: string, sessions: RaceSession[], results: RaceResult[]): DriverComparisonStats {
  const raceSessions = sessions.filter(session => session.session_kind === 'race')
  const qualifyingSessions = sessions.filter(session => session.session_kind === 'qualifying')
  const raceRows = results.filter(result => result.driver_id === driverId && raceSessions.some(session => session.id === result.session_id))
  const qualifyingRows = results.filter(result => result.driver_id === driverId && qualifyingSessions.some(session => session.id === result.session_id))
  const classified = raceRows.filter(result => result.is_classified && result.position > 0)
  const speeds = raceRows.map(result => result.average_speed_kmh === null ? null : Number(result.average_speed_kmh)).filter((value): value is number => value !== null && Number.isFinite(value) && value > 0)
  const bestLaps = raceRows.map(result => result.best_lap_ms).filter(value => value > 0)
  const fastestLaps = raceRows.filter(result => {
    const sessionTimes = results.filter(item => item.session_id === result.session_id && item.best_lap_ms > 0).map(item => item.best_lap_ms)
    return sessionTimes.length > 0 && result.best_lap_ms === Math.min(...sessionTimes)
  }).length
  return {
    starts: raceRows.length,
    wins: classified.filter(result => result.position === 1).length,
    podiums: classified.filter(result => result.position <= 3).length,
    poles: qualifyingRows.filter(result => result.is_classified && result.position === 1).length,
    fastestLaps,
    totalLaps: raceRows.reduce((total, result) => total + Math.max(0, Number(result.laps_completed || 0)), 0),
    bestLap: bestLaps.length ? Math.min(...bestLaps) : null,
    averageSpeed: speeds.length ? speeds.reduce((sum, value) => sum + value, 0) / speeds.length : null,
    averageFinish: classified.length ? classified.reduce((sum, result) => sum + result.position, 0) / classified.length : null,
  }
}

const CIRCUIT_ANNOTATION_META: Record<CircuitAnnotationType, { label: string; symbol: string; color: string }> = {
  incident: { label: 'Batida / incidente', symbol: '!', color: '#f05252' },
  speed: { label: 'Pico de velocidade', symbol: '⚡', color: '#f4b942' },
  overtake: { label: 'Ultrapassagem', symbol: '↗', color: '#40b6f4' },
  braking: { label: 'Ponto de frenagem', symbol: 'B', color: '#a78bfa' },
  racing_line: { label: 'Curva / referência', symbol: '↝', color: '#42c99a' },
}

const TEAM_ICON_FILES: Record<string, string> = {
  'ASTON MARTIN': 'aston-martin.svg',
  AUDI: 'audi.svg',
  FERRARI: 'ferrari.svg',
  HAAS: 'haas.svg',
  MCLAREN: 'mclaren.svg',
  MERCEDES: 'mercedes.svg',
  'RED BULL': 'red-bull.svg',
}

function getTeamIconSrc(team?: Team | null): string | undefined {
  if (!team) return undefined
  if (team.icon_url) return team.icon_url

  const key = team.name.trim().toLocaleUpperCase('en-US')
  const filename = TEAM_ICON_FILES[key]
  return filename ? `${import.meta.env.BASE_URL}team-icons/${filename}` : undefined
}

const DEFAULT_ROUNDS: Round[] = Array.from({ length: 12 }, (_, index) => ({
  id: String(index + 1),
  round_number: index + 1,
  title: 'Etapa ' + String(index + 1).padStart(2, '0'),
  race_date: null,
  venue: null,
  status: 'upcoming',
  circuit_image_url: null,
  circuit_path: [],
}))

type Page = 'overview' | 'standings' | 'race-center' | 'duels' | 'people' | 'profile' | 'calendar' | 'fans' | 'gallery' | 'pilot' | 'season-setup'

type SelectedProfile = { kind: 'driver' | 'team'; id: string }

type FanStats = {
  likes: number
  favorites: number
  viewerLiked: boolean
  viewerFavorited: boolean
}

const EMPTY_FAN_STATS: FanStats = { likes: 0, favorites: 0, viewerLiked: false, viewerFavorited: false }

type FanComment = {
  id: string
  driver_id: string
  display_name: string
  body: string
  created_at: string
}

type GalleryMedia = {
  id: string
  driver_id: string
  media_type: 'image' | 'video' | string
  storage_path: string
  original_file_name: string
  caption: string
  content_type: string
  file_size_bytes: number
  created_at: string
}

type SeasonSetup = {
  season_year: number
  teams_duos_confirmed: boolean
  kart_numbers_confirmed: boolean
  calendar_confirmed: boolean
  scoring_system: string
  regulations: string
  tiebreakers: string
  meeting_notes: string
  updated_at: string
  updated_by: string | null
}

const DEFAULT_SEASON_SETUP: SeasonSetup = {
  season_year: 2027,
  teams_duos_confirmed: false,
  kart_numbers_confirmed: false,
  calendar_confirmed: false,
  scoring_system: '',
  regulations: '',
  tiebreakers: '',
  meeting_notes: '',
  updated_at: '',
  updated_by: null,
}

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

type NewsPost = {
  id: string
  title: string
  category: 'Comunicado' | 'Temporada' | 'Etapa' | 'Bastidores' | 'Escuderia'
  excerpt: string
  body: string
  cover_image_url: string | null
  is_published: boolean
  is_featured: boolean
  published_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

const RESERVED_FAN_NAME_WORDS = new Set([
  'teste', 'test', 'anonimo', 'anonima', 'anonymous', 'torcida',
  'torcedor', 'torcedora', 'visitante', 'usuario', 'admin',
  'administrador', 'administradora', 'name', 'nome', 'semnome',
  'apelido', 'fan', 'fa', 'user', 'guest', 'bot', 'robot',
  'qwerty', 'asdf', 'kkkk', 'hahaha', 'haha', 'lol', 'abc',
  'abcdef', '123'
])

function normalizeFanDisplayName(value: string) {
  return value.trim().replace(/\s+/g, ' ')
}

function validateFanDisplayName(value: string) {
  const normalized = normalizeFanDisplayName(value)
  if (normalized.length < 4 || normalized.length > 60) {
    return 'Informe seu nome e sobrenome (de 4 a 60 caracteres).'
  }
  if (!/^\p{L}[\p{L}'’\-]{1,}(?: \p{L}[\p{L}'’\-]{1,})+$/u.test(normalized)) {
    return 'Use nome e sobrenome, somente com letras. Números e palavras soltas não são aceitos.'
  }
  const words = normalized.toLocaleLowerCase('pt-BR')
    .normalize('NFD').replace(/\p{Diacritic}/gu, '').split(' ')
  if (words.some(word => RESERVED_FAN_NAME_WORDS.has(word))) {
    return 'Digite seu nome e sobrenome, não apelidos ou palavras genéricas.'
  }
  return ''
}

function formatNewsDate(value: string | null) {
  if (!value) return 'RASCUNHO'
  return new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
}

function formatFanCommentDate(value: string) {
  return new Date(value).toLocaleString('pt-BR', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
  })
}

function isRoundDatePast(value?: string | null) {
  if (!value) return false
  const endOfDay = new Date(value + 'T23:59:59')
  return Number.isFinite(endOfDay.getTime()) && endOfDay.getTime() < Date.now()
}

function formatRoundDate(value?: string | null) {
  if (!value) return 'DATA A DEFINIR'
  return new Date(value + 'T00:00:00').toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).replace('.', '').toUpperCase()
}

function getRoundStatusLabel(status: Round['status']) {
  if (status === 'completed') return 'CONCLUÍDA'
  if (status === 'postponed') return 'ADIADA'
  return 'A DEFINIR'
}



const COUNTRY_CODES = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`.split(' ')
const CountryDisplayNames = (Intl as unknown as {
  DisplayNames: new (locales: string[], options: { type: 'region' }) => { of: (code: string) => string | undefined }
}).DisplayNames
const countryDisplayNames = new CountryDisplayNames(['pt-BR'], { type: 'region' })
const NATIONALITY_OPTIONS = COUNTRY_CODES
  .map(code => ({ code, name: countryDisplayNames.of(code) || code }))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))

function getNationalityInfo(code?: string | null) {
  const normalized = (code || '').trim().toUpperCase()
  return NATIONALITY_OPTIONS.find(country => country.code === normalized) || null
}

function getNationalityFlagUrl(code?: string | null) {
  const normalized = (code || '').trim().toLowerCase()
  return /^[a-z]{2}$/.test(normalized) ? `https://flagcdn.com/w40/${normalized}.png` : ''
}

type NationalityPickerProps = {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  label?: string
  compact?: boolean
}

function NationalityPicker({
  value,
  onChange,
  disabled = false,
  label = 'NACIONALIDADE',
  compact = false,
}: NationalityPickerProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const selected = getNationalityInfo(value)
  const normalizedSearch = search.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR')
  const filteredCountries = NATIONALITY_OPTIONS.filter(country => {
    const haystack = (country.name + ' ' + country.code).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR')
    return haystack.includes(normalizedSearch)
  })

  return (
    <div className={'nationality-picker' + (compact ? ' nationality-picker-compact' : '')}>
      <span className="nationality-picker-label">{label}</span>
      <button
        type="button"
        className="nationality-picker-trigger"
        onClick={() => { if (!disabled) { setOpen(current => !current); setSearch('') } }}
        disabled={disabled}
        aria-expanded={open}
        aria-label={label}
      >
        <span className="nationality-picker-flag">
          {selected
            ? <img src={getNationalityFlagUrl(selected.code)} alt={'Bandeira de ' + selected.name} />
            : <Flag size={18} />}
        </span>
        <span className="nationality-picker-selected">
          <strong>{selected?.name || 'Selecione seu país'}</strong>
          <small>{selected ? selected.code + ' · Nacionalidade' : 'Todas as bandeiras disponíveis'}</small>
        </span>
        <ChevronDown size={16} className={open ? 'nationality-picker-chevron is-open' : 'nationality-picker-chevron'} />
      </button>
      {open && (
        <div className="nationality-picker-panel">
          <div className="nationality-picker-search">
            <span><Search size={15} /></span>
            <input
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Buscar país ou sigla..."
              aria-label="Buscar país"
            />
            <small>{filteredCountries.length}</small>
          </div>
          <div className="nationality-picker-options" role="listbox" aria-label="Países">
            {filteredCountries.map(country => (
              <button
                type="button"
                key={country.code}
                role="option"
                aria-selected={value === country.code}
                className={value === country.code ? 'nationality-picker-option selected' : 'nationality-picker-option'}
                onClick={() => { onChange(country.code); setOpen(false); setSearch('') }}
              >
                <img src={getNationalityFlagUrl(country.code)} alt="" loading="lazy" />
                <span>{country.name}</span>
                <small>{country.code}</small>
                {value === country.code && <Check size={14} />}
              </button>
            ))}
            {filteredCountries.length === 0 && <div className="nationality-picker-empty">Nenhum país encontrado.</div>}
          </div>
          <button
            type="button"
            className="nationality-picker-clear"
            onClick={() => { onChange(''); setOpen(false); setSearch('') }}
          >
            Limpar nacionalidade
          </button>
        </div>
      )}
    </div>
  )
}




function App() {
  const [activePage, setActivePage] = useState<Page>('overview')
  const [peopleTab, setPeopleTab] = useState<'drivers' | 'teams' | 'duels'>('drivers')
  const [calendarTab, setCalendarTab] = useState<'calendar' | 'circuit'>('calendar')
  const [selectedCircuitRoundId, setSelectedCircuitRoundId] = useState('')
  const [selectedRaceCenterRoundId, setSelectedRaceCenterRoundId] = useState('')
  const [duelDriverAId, setDuelDriverAId] = useState('')
  const [duelDriverBId, setDuelDriverBId] = useState('')
  const [selectedProfile, setSelectedProfile] = useState<SelectedProfile | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [drivers, setDrivers] = useState<Driver[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [rounds, setRounds] = useState<Round[]>(DEFAULT_ROUNDS)
  const [loading, setLoading] = useState(true)
  const [user, setUser] = useState<{ id: string; email?: string } | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [showLogin, setShowLogin] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploadingTeamId, setUploadingTeamId] = useState<string | null>(null)
  const [uploadingTeamIconId, setUploadingTeamIconId] = useState<string | null>(null)
  const [uploadingDriverId, setUploadingDriverId] = useState<string | null>(null)
  const [teamDriverSelections, setTeamDriverSelections] = useState<Record<string, string>>({})
  const [assigningDriverId, setAssigningDriverId] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [fanVoterKey, setFanVoterKey] = useState<string | null>(null)
  const [fanStats, setFanStats] = useState<Record<string, FanStats>>({})
  const [fanVotingKey, setFanVotingKey] = useState<string | null>(null)
  const [fanComments, setFanComments] = useState<FanComment[]>([])
  const [commentDisplayName, setCommentDisplayName] = useState('')
  const [commentBody, setCommentBody] = useState('')
  const [commentDriverId, setCommentDriverId] = useState('')
  const [commentFilterDriverId, setCommentFilterDriverId] = useState('all')
  const [commentSubmitting, setCommentSubmitting] = useState(false)
  const [commentError, setCommentError] = useState('')
  const [galleryItems, setGalleryItems] = useState<GalleryMedia[]>([])
  const [galleryLoading, setGalleryLoading] = useState(false)
  const [galleryFilter, setGalleryFilter] = useState<'all' | 'image' | 'video'>('all')
  const [galleryFile, setGalleryFile] = useState<File | null>(null)
  const [galleryCaption, setGalleryCaption] = useState('')
  const [galleryUploading, setGalleryUploading] = useState(false)
  const [newsPosts, setNewsPosts] = useState<NewsPost[]>([])
  const [newsLoading, setNewsLoading] = useState(false)
  const [newsEditorOpen, setNewsEditorOpen] = useState(false)
  const [editingNewsId, setEditingNewsId] = useState<string | null>(null)
  const [newsTitle, setNewsTitle] = useState('')
  const [newsCategory, setNewsCategory] = useState<NewsPost['category']>('Comunicado')
  const [newsExcerpt, setNewsExcerpt] = useState('')
  const [newsBody, setNewsBody] = useState('')
  const [newsCoverImageUrl, setNewsCoverImageUrl] = useState('')
  const [newsCoverFile, setNewsCoverFile] = useState<File | null>(null)
  const [newsPublishNow, setNewsPublishNow] = useState(true)
  const [newsFeatured, setNewsFeatured] = useState(false)
  const [newsSaving, setNewsSaving] = useState(false)
  const [selectedNewsPostId, setSelectedNewsPostId] = useState<string | null>(null)
  const [seasonSetup, setSeasonSetup] = useState<SeasonSetup>(DEFAULT_SEASON_SETUP)
  const [seasonSetupLoading, setSeasonSetupLoading] = useState(false)
  const [seasonSetupSaving, setSeasonSetupSaving] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [appInstalled, setAppInstalled] = useState(false)
  const [circuitAnnotations, setCircuitAnnotations] = useState<CircuitAnnotation[]>([])
  const [circuitLoading, setCircuitLoading] = useState(false)
  const [circuitAnnotationPoint, setCircuitAnnotationPoint] = useState<CircuitPathPoint | null>(null)
  const [circuitAnnotationType, setCircuitAnnotationType] = useState<CircuitAnnotationType>('incident')
  const [circuitDriverId, setCircuitDriverId] = useState('')
  const [circuitPilotCode, setCircuitPilotCode] = useState('')
  const [circuitPilotVerified, setCircuitPilotVerified] = useState(false)
  const [circuitPilotVerifying, setCircuitPilotVerifying] = useState(false)
  const [circuitAccessDriverId, setCircuitAccessDriverId] = useState('')
  const [circuitAccessCode, setCircuitAccessCode] = useState('')
  const [circuitAccessSaving, setCircuitAccessSaving] = useState(false)
  const [pilotProfileKartNumber, setPilotProfileKartNumber] = useState('00')
  const [pilotProfileNickname, setPilotProfileNickname] = useState('')
  const [pilotProfileBio, setPilotProfileBio] = useState('')
  const [pilotProfileInstagram, setPilotProfileInstagram] = useState('')
  const [pilotProfileNationality, setPilotProfileNationality] = useState('')
  const [pilotProfileSaving, setPilotProfileSaving] = useState(false)
  const [kartNumberSavingId, setKartNumberSavingId] = useState<string | null>(null)
  const [nationalitySavingId, setNationalitySavingId] = useState<string | null>(null)
  const [pilotPhotoUploading, setPilotPhotoUploading] = useState(false)
  const [raceSessions, setRaceSessions] = useState<RaceSession[]>([])
  const [raceResults, setRaceResults] = useState<RaceResult[]>([])
  const [raceAnalyticsLoading, setRaceAnalyticsLoading] = useState(false)
  const [raceMetric, setRaceMetric] = useState<RaceMetric>('best_lap')
  const [showRaceImport, setShowRaceImport] = useState(false)
  const [raceImportRoundId, setRaceImportRoundId] = useState('')
  const [raceImportKind, setRaceImportKind] = useState<'practice' | 'qualifying' | 'race' | 'time_trial' | 'other'>('race')
  const [raceImportName, setRaceImportName] = useState('Corrida')
  const [raceImportFile, setRaceImportFile] = useState<File | null>(null)
  const [raceImportHash, setRaceImportHash] = useState('')
  const [raceImportTitle, setRaceImportTitle] = useState('')
  const [raceImportRows, setRaceImportRows] = useState<RaceImportRow[]>([])
  const [raceImportPages, setRaceImportPages] = useState(0)
  const [raceImportParsing, setRaceImportParsing] = useState(false)
  const [raceImportSaving, setRaceImportSaving] = useState(false)
  const [raceImportError, setRaceImportError] = useState('')
  const [circuitDescription, setCircuitDescription] = useState('')
  const [circuitSpeed, setCircuitSpeed] = useState('')
  const [circuitSubmitting, setCircuitSubmitting] = useState(false)
  const [activeCircuitAnnotationId, setActiveCircuitAnnotationId] = useState('')
  const [uploadingCircuitRoundId, setUploadingCircuitRoundId] = useState<string | null>(null)
  const [circuitAspectRatio, setCircuitAspectRatio] = useState('16 / 9')
  const [isDrawingCircuitPath, setIsDrawingCircuitPath] = useState(false)
  const [circuitPathDraft, setCircuitPathDraft] = useState<CircuitPathPoint[]>([])

  const [teamName, setTeamName] = useState('')
  const [teamColor, setTeamColor] = useState('#e52d3b')
  const [driverName, setDriverName] = useState('')
  const [kartNumber, setKartNumber] = useState('')
  const [driverTeam, setDriverTeam] = useState('')

  const demoMode = !supabase

  const loadData = useCallback(async () => {
    if (!supabase) {
      setDrivers([])
      setTeams([])
      setRounds(DEFAULT_ROUNDS)
      setLoading(false)
      return
    }
    setLoading(true)
    const [driverResult, teamResult, roundResult] = await Promise.all([
      supabase.from('drivers').select('*').eq('active', true).order('points', { ascending: false }).order('full_name'),
      supabase.from('teams').select('*').order('name'),
      supabase.from('rounds').select('*').order('round_number'),
    ])
    const issue = driverResult.error || teamResult.error || roundResult.error
    if (issue) {
      setToast('Não foi possível carregar os dados: ' + issue.message)
    } else {
      setDrivers((driverResult.data || []) as Driver[])
      setTeams((teamResult.data || []) as Team[])
      const roundRows = (roundResult.data || []) as unknown as Round[]
      setRounds(roundRows.length ? roundRows : DEFAULT_ROUNDS)
    }
    setLoading(false)
  }, [])

  const loadGallery = useCallback(async () => {
    if (!supabase) {
      setGalleryItems([])
      setGalleryLoading(false)
      return
    }

    setGalleryLoading(true)
    const { data, error } = await supabase
      .from('race_gallery_media')
      .select('id, driver_id, media_type, storage_path, original_file_name, caption, content_type, file_size_bytes, created_at')
      .order('created_at', { ascending: false })
      .limit(100)

    if (error) {
      setToast('Não foi possível carregar a galeria: ' + error.message)
      setGalleryItems([])
    } else {
      setGalleryItems((data || []) as GalleryMedia[])
    }
    setGalleryLoading(false)
  }, [])

  const loadSeasonSetup = useCallback(async () => {
    if (!supabase) {
      setSeasonSetup(DEFAULT_SEASON_SETUP)
      setSeasonSetupLoading(false)
      return
    }
    setSeasonSetupLoading(true)
    const { data, error } = await supabase
      .from('season_setup')
      .select('*')
      .eq('season_year', 2027)
      .maybeSingle()
    if (error) {
      setToast('Não foi possível carregar a configuração da temporada: ' + error.message)
    } else {
      setSeasonSetup(data ? { ...DEFAULT_SEASON_SETUP, ...data } as SeasonSetup : DEFAULT_SEASON_SETUP)
    }
    setSeasonSetupLoading(false)
  }, [])

  const loadNews = useCallback(async () => {
    if (!supabase) { setNewsPosts([]); setNewsLoading(false); return }
    setNewsLoading(true)
    const { data, error } = await supabase.from('news_posts').select('*')
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false }).limit(40)
    if (error) setToast('Não foi possível carregar as publicações: ' + error.message)
    else setNewsPosts((data || []) as NewsPost[])
    setNewsLoading(false)
  }, [])

  const loadRaceAnalytics = useCallback(async () => {
    if (!supabase) {
      setRaceSessions([])
      setRaceResults([])
      setRaceAnalyticsLoading(false)
      return
    }

    setRaceAnalyticsLoading(true)
    const { data: sessions, error: sessionError } = await supabase
      .from('race_sessions')
      .select('id, round_id, session_name, session_kind, report_title, report_file_name, report_storage_path, report_sha256, imported_at')
      .order('imported_at', { ascending: true })

    if (sessionError) {
      setToast('Não foi possível carregar os relatórios de corrida: ' + sessionError.message)
      setRaceAnalyticsLoading(false)
      return
    }

    const sessionRows = (sessions || []) as RaceSession[]
    setRaceSessions(sessionRows)
    if (sessionRows.length === 0) {
      setRaceResults([])
      setRaceAnalyticsLoading(false)
      return
    }

    const { data: results, error: resultError } = await supabase
      .from('race_results')
      .select('*')
      .in('session_id', sessionRows.map(session => session.id))
      .order('position', { ascending: true })

    if (resultError) {
      setToast('Não foi possível carregar os tempos das corridas: ' + resultError.message)
      setRaceResults([])
    } else {
      setRaceResults((results || []) as RaceResult[])
    }
    setRaceAnalyticsLoading(false)
  }, [])

  const loadCircuitAnnotations = useCallback(async () => {
    if (!supabase || !selectedCircuitRoundId) {
      setCircuitAnnotations([])
      setCircuitLoading(false)
      return
    }
    setCircuitLoading(true)
    const { data, error } = await supabase
      .from('circuit_annotations')
      .select('*')
      .eq('round_id', selectedCircuitRoundId)
      .order('created_at', { ascending: true })

    if (error) {
      setToast('Não foi possível carregar as marcações da pista: ' + error.message)
    } else {
      setCircuitAnnotations((data || []) as CircuitAnnotation[])
    }
    setCircuitLoading(false)
  }, [selectedCircuitRoundId])

  const loadFanComments = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase
      .from('fan_comments')
      .select('id, driver_id, display_name, body, created_at')
      .order('created_at', { ascending: false })
      .limit(100)
    if (error) {
      setCommentError('Não foi possível carregar os comentários: ' + error.message)
      return
    }
    setFanComments((data || []) as FanComment[])
  }, [])

  const loadFanStats = useCallback(async () => {
    if (!supabase || !fanVoterKey) return
    const { data, error } = await supabase.rpc('get_driver_fan_stats', { p_voter_key: fanVoterKey })
    if (error) {
      setToast('Não foi possível carregar os dados da torcida: ' + error.message)
      return
    }
    const nextStats: Record<string, FanStats> = {}
    for (const item of data || []) {
      nextStats[item.driver_id] = {
        likes: Number(item.likes || 0),
        favorites: Number(item.favorites || 0),
        viewerLiked: item.viewer_liked,
        viewerFavorited: item.viewer_favorited,
      }
    }
    setFanStats(nextStats)
  }, [fanVoterKey])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const storageKey = 'formula-clt-fan-voter-v1'
    const savedName = window.localStorage.getItem('formula-clt-fan-display-name-v1')
    if (savedName) setCommentDisplayName(savedName)
    const saved = window.localStorage.getItem(storageKey)
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    if (saved && uuidPattern.test(saved)) {
      setFanVoterKey(saved)
      return
    }
    const voterKey = typeof window.crypto?.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, char => {
          const random = Math.random() * 16 | 0
          return (char === 'x' ? random : (random & 0x3 | 0x8)).toString(16)
        })
    window.localStorage.setItem(storageKey, voterKey)
    setFanVoterKey(voterKey)
  }, [])

  useEffect(() => {
    if (fanVoterKey) loadFanStats()
  }, [fanVoterKey, loadFanStats])

  useEffect(() => {
    if (activePage === 'fans') loadFanComments()
  }, [activePage, loadFanComments])

  useEffect(() => {
    if (activePage === 'gallery' || activePage === 'profile') loadGallery()
  }, [activePage, loadGallery])

  useEffect(() => {
    if (activePage !== 'season-setup') return
    loadSeasonSetup()
  }, [activePage, loadSeasonSetup])

  useEffect(() => {
    if (activePage !== 'overview') return
    loadNews()
    const refreshId = window.setInterval(loadNews, 60000)
    return () => window.clearInterval(refreshId)
  }, [activePage, isAdmin, loadNews])

  useEffect(() => {
    if (!rounds.length) return
    if (!selectedCircuitRoundId || !rounds.some(round => round.id === selectedCircuitRoundId)) {
      setSelectedCircuitRoundId(rounds[0].id)
    }
  }, [rounds, selectedCircuitRoundId])

  useEffect(() => {
    setCircuitAspectRatio('16 / 9')
    setCircuitAnnotationPoint(null)
    setActiveCircuitAnnotationId('')
    setIsDrawingCircuitPath(false)
    setCircuitPathDraft([])
  }, [selectedCircuitRoundId])

  useEffect(() => {
    if (!isAdmin) setIsDrawingCircuitPath(false)
  }, [isAdmin])

  useEffect(() => {
    if (activePage !== 'overview' && activePage !== 'race-center' && activePage !== 'profile') return
    loadRaceAnalytics()
    const refreshId = window.setInterval(loadRaceAnalytics, 30000)
    return () => window.clearInterval(refreshId)
  }, [activePage, loadRaceAnalytics])

  useEffect(() => {
    if (!rounds.length || raceImportRoundId) return
    const kartPointRound = rounds.find(round => (round.venue || '').toLowerCase().includes('kart point'))
    setRaceImportRoundId((kartPointRound || rounds[0]).id)
  }, [rounds, raceImportRoundId])

  useEffect(() => {
    if (activePage !== 'calendar' || calendarTab !== 'circuit' || !selectedCircuitRoundId) return
    loadCircuitAnnotations()
    const refreshId = window.setInterval(loadCircuitAnnotations, 30000)
    return () => window.clearInterval(refreshId)
  }, [activePage, calendarTab, selectedCircuitRoundId, loadCircuitAnnotations])

  useEffect(() => {
    if (activePage !== 'fans' || !fanVoterKey) return
    const refreshId = window.setInterval(() => {
      loadFanStats()
      loadFanComments()
    }, 30000)
    return () => window.clearInterval(refreshId)
  }, [activePage, fanVoterKey, loadFanStats, loadFanComments])

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true
    setAppInstalled(standalone)

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const onAppInstalled = () => {
      setAppInstalled(true)
      setInstallPrompt(null)
      notify('Fórmula CLT instalado com sucesso!')
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onAppInstalled)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', {
        scope: import.meta.env.BASE_URL,
      }).catch(() => {
        // The website remains fully usable when service workers are unavailable.
      })
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      window.removeEventListener('appinstalled', onAppInstalled)
    }
  }, [])

  useEffect(() => {
    loadData()
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ? { id: data.session.user.id, email: data.session.user.email } : null))
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ? { id: session.user.id, email: session.user.email } : null)
      if (!session?.user) setIsAdmin(false)
    })
    return () => authListener.subscription.unsubscribe()
  }, [loadData])

  useEffect(() => {
    let active = true
    if (!supabase || !user) {
      setIsAdmin(false)
      return
    }
    supabase.rpc('is_admin').then(({ data, error }) => {
      if (active) setIsAdmin(!error && data === true)
    })
    return () => { active = false }
  }, [user])

  const sortedDrivers = useMemo(
    () => [...drivers].sort((a, b) => b.points - a.points || b.wins - a.wins || a.full_name.localeCompare(b.full_name)),
    [drivers],
  )
  const standingsAreActive = sortedDrivers.some(driver => driver.points > 0 || driver.wins > 0)
  const nextRound = rounds.find(round => round.status === 'upcoming' && !isRoundDatePast(round.race_date))
    || rounds.find(round => round.status !== 'completed' && !isRoundDatePast(round.race_date))
    || rounds.find(round => round.status === 'upcoming')
  const selectedCircuitRound = rounds.find(round => round.id === selectedCircuitRoundId) || rounds[0] || null
  const selectedCircuitAnnotation = circuitAnnotations.find(item => item.id === activeCircuitAnnotationId) || null
  const activePilotProfile = drivers.find(driver => driver.id === circuitDriverId) || null
  const activePilotPosition = activePilotProfile ? sortedDrivers.findIndex(driver => driver.id === activePilotProfile.id) + 1 : 0
  const leader = sortedDrivers[0]
  const fanLeaderboard = useMemo(() => [...drivers]
    .map(driver => ({ driver, stats: fanStats[driver.id] || EMPTY_FAN_STATS }))
    .sort((a, b) =>
      (b.stats.likes + b.stats.favorites) - (a.stats.likes + a.stats.favorites) ||
      b.stats.favorites - a.stats.favorites ||
      a.driver.full_name.localeCompare(b.driver.full_name)),
    [drivers, fanStats])
  const totalFanLikes = fanLeaderboard.reduce((total, item) => total + item.stats.likes, 0)
  const totalFanFavorites = fanLeaderboard.reduce((total, item) => total + item.stats.favorites, 0)
  const fanLeader = fanLeaderboard[0]
  const raceChartSessions = useMemo(() => [...raceSessions].sort((a, b) => {
    const roundA = rounds.find(round => round.id === a.round_id)?.round_number || 99
    const roundB = rounds.find(round => round.id === b.round_id)?.round_number || 99
    return roundA - roundB || new Date(a.imported_at).getTime() - new Date(b.imported_at).getTime()
  }), [raceSessions, rounds])
  const raceChartDrivers = useMemo(() => sortedDrivers
    .filter(driver => raceResults.some(result => result.driver_id === driver.id))
    .slice(0, 6), [sortedDrivers, raceResults])
  const raceChartPoints = useMemo(() => raceChartDrivers.map(driver => ({
    driver,
    points: raceChartSessions.map(session => {
      const result = raceResults.find(item => item.session_id === session.id && item.driver_id === driver.id)
      const value = result ? getRaceMetricValue(result, raceMetric) : null
      return result && value !== null ? { sessionId: session.id, result, value } : null
    }),
  })), [raceChartDrivers, raceChartSessions, raceResults, raceMetric])
  const raceChartValues = raceChartPoints.flatMap(series => series.points.filter((point): point is NonNullable<typeof point> => point !== null).map(point => point.value))
  const raceChartMin = raceChartValues.length ? Math.min(...raceChartValues) : 0
  const raceChartMax = raceChartValues.length ? Math.max(...raceChartValues) : 1
  const raceChartHasValues = raceChartValues.length > 0
  const selectedRaceCenterRound = rounds.find(round => round.id === selectedRaceCenterRoundId) || null
  const duelDriverA = drivers.find(driver => driver.id === duelDriverAId) || sortedDrivers[0] || null
  const duelDriverB = drivers.find(driver => driver.id === duelDriverBId) || sortedDrivers.find(driver => driver.id !== duelDriverA?.id) || null
  const duelStatsA = duelDriverA ? getDriverComparisonStats(duelDriverA.id, raceSessions, raceResults) : null
  const duelStatsB = duelDriverB ? getDriverComparisonStats(duelDriverB.id, raceSessions, raceResults) : null
  const selectedRaceCenterSessions = selectedRaceCenterRound
    ? raceChartSessions.filter(session => session.round_id === selectedRaceCenterRound.id)
    : []
  const selectedRaceCenterSessionIds = new Set(selectedRaceCenterSessions.map(session => session.id))
  const selectedRaceCenterResults = raceResults.filter(result => selectedRaceCenterSessionIds.has(result.session_id))
  const selectedRaceCenterLaps = selectedRaceCenterResults.reduce((total, result) => total + Math.max(0, Number(result.laps_completed || 0)), 0)
  const selectedRaceCenterBestLap = selectedRaceCenterResults.reduce(
    (best, result) => result.best_lap_ms > 0 && result.best_lap_ms < best ? result.best_lap_ms : best,
    Number.POSITIVE_INFINITY,
  )
  const selectedProfileDriver = selectedProfile?.kind === 'driver'
    ? drivers.find(driver => driver.id === selectedProfile.id) || null
    : null
  const selectedProfileTeam = selectedProfile?.kind === 'team'
    ? teams.find(team => team.id === selectedProfile.id) || null
    : null
  const selectedProfileMembers = selectedProfileTeam
    ? drivers.filter(driver => driver.team_id === selectedProfileTeam.id).sort((a, b) => a.full_name.localeCompare(b.full_name))
    : selectedProfileDriver ? [selectedProfileDriver] : []
  const selectedProfileDriverIds = new Set(selectedProfileMembers.map(driver => driver.id))
  const selectedProfileRows = useMemo(() => {
    if (!selectedProfile) return []
    const driverIds = selectedProfile.kind === 'driver'
      ? new Set([selectedProfile.id])
      : new Set(drivers.filter(driver => driver.team_id === selectedProfile.id).map(driver => driver.id))
    return raceResults
      .filter(result => driverIds.has(result.driver_id))
      .map(result => {
        const session = raceSessions.find(item => item.id === result.session_id)
        return session ? { result, session, round: rounds.find(item => item.id === session.round_id) || null } : null
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => new Date(b.session.imported_at).getTime() - new Date(a.session.imported_at).getTime())
  }, [selectedProfile, drivers, raceResults, raceSessions, rounds])
  const selectedProfileRaceRows = selectedProfileRows.filter(item => item.session.session_kind === 'race')
  const selectedProfileQualifyingRows = selectedProfileRows.filter(item => item.session.session_kind === 'qualifying')
  const selectedProfileOfficialPoints = selectedProfileDriver
    ? selectedProfileDriver.points
    : selectedProfileMembers.reduce((total, driver) => total + driver.points, 0)
  const selectedProfileOfficialWins = selectedProfileDriver
    ? selectedProfileDriver.wins
    : selectedProfileMembers.reduce((total, driver) => total + driver.wins, 0)
  const anyOfficialScorePublished = drivers.some(driver => driver.points > 0 || driver.wins > 0)
  const setupCompletionCount = [
    seasonSetup.teams_duos_confirmed,
    seasonSetup.kart_numbers_confirmed,
    seasonSetup.scoring_system.trim().length > 0,
    seasonSetup.regulations.trim().length > 0,
    seasonSetup.tiebreakers.trim().length > 0,
    seasonSetup.calendar_confirmed,
  ].filter(Boolean).length
  const setupCompletionPercent = Math.round((setupCompletionCount / 6) * 100)
  const driversWithoutTeam = drivers.filter(driver => !driver.team_id)
  const duplicateKartNumbers = [...new Set(drivers.map(driver => driver.kart_number.trim()).filter(Boolean))]
    .filter(number => drivers.filter(driver => driver.kart_number.trim() === number).length > 1)
  const roundsWithDateCount = rounds.filter(round => Boolean(round.race_date)).length
  const selectedProfilePosition = selectedProfileDriver
    ? anyOfficialScorePublished ? sortedDrivers.findIndex(driver => driver.id === selectedProfileDriver.id) + 1 : 0
    : selectedProfileTeam
      ? anyOfficialScorePublished
        ? [...teams].sort((a, b) =>
            drivers.filter(driver => driver.team_id === b.id).reduce((sum, driver) => sum + driver.points, 0) -
            drivers.filter(driver => driver.team_id === a.id).reduce((sum, driver) => sum + driver.points, 0)
          ).findIndex(team => team.id === selectedProfileTeam.id) + 1
        : 0
      : 0
  const selectedProfilePodiums = selectedProfileRaceRows.filter(item =>
    item.result.is_classified && item.result.position >= 1 && item.result.position <= 3
  ).length
  const selectedProfilePoles = selectedProfileQualifyingRows.filter(item =>
    item.result.is_classified && item.result.position === 1
  ).length
  const selectedProfileFastestLaps = selectedProfileRaceRows.filter(item => {
    const times = raceResults
      .filter(result => result.session_id === item.session.id && result.best_lap_ms > 0)
      .map(result => result.best_lap_ms)
    return times.length > 0 && item.result.best_lap_ms === Math.min(...times)
  }).length
  const selectedProfileTotalLaps = selectedProfileRaceRows.reduce(
    (total, item) => total + Math.max(0, Number(item.result.laps_completed || 0)), 0
  )
  const selectedProfileBestLap = selectedProfileRaceRows.reduce(
    (best, item) => item.result.best_lap_ms > 0 && item.result.best_lap_ms < best ? item.result.best_lap_ms : best,
    Number.POSITIVE_INFINITY,
  )
  const selectedProfileAverageSpeedValues = selectedProfileRaceRows
    .map(item => item.result.average_speed_kmh === null ? null : Number(item.result.average_speed_kmh))
    .filter((value): value is number => value !== null && Number.isFinite(value) && value > 0)
  const selectedProfileAverageSpeed = selectedProfileAverageSpeedValues.length
    ? selectedProfileAverageSpeedValues.reduce((total, value) => total + value, 0) / selectedProfileAverageSpeedValues.length
    : null
  const selectedProfileGalleryItems = galleryItems.filter(item => selectedProfileDriverIds.has(item.driver_id))
  const publicNewsPosts = newsPosts.filter(post => post.is_published)
  const featuredNewsPost = publicNewsPosts.find(post => post.is_featured) || publicNewsPosts[0] || null
  const latestNewsPosts = publicNewsPosts.filter(post => post.id !== featuredNewsPost?.id).slice(0, 3)
  const selectedPublicNewsPost = publicNewsPosts.find(post => post.id === selectedNewsPostId) || null
  const newsroomDraftCount = newsPosts.filter(post => !post.is_published).length
  const latestOfficialSession = raceChartSessions[raceChartSessions.length - 1] || null
  const latestOfficialRound = latestOfficialSession ? rounds.find(round => round.id === latestOfficialSession.round_id) || null : null
  const latestOfficialResultCount = latestOfficialSession ? raceResults.filter(result => result.session_id === latestOfficialSession.id).length : 0
  const homeUpcomingRounds = rounds.filter(round => round.status === 'upcoming').slice(0, 3)
  const visibleFanComments = useMemo(
    () => commentFilterDriverId === 'all'
      ? fanComments
      : fanComments.filter(comment => comment.driver_id === commentFilterDriverId),
    [fanComments, commentFilterDriverId],
  )
  const filteredGalleryItems = useMemo(
    () => galleryFilter === 'all'
      ? galleryItems
      : galleryItems.filter(item => item.media_type === galleryFilter),
    [galleryItems, galleryFilter],
  )

  function notify(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(''), 4500)
  }

  async function installApp() {
    if (appInstalled) return
    if (!installPrompt) {
      notify('Para instalar: no Android/Chrome, abra o menu do navegador e escolha “Instalar app”. No iPhone, use Compartilhar > Adicionar à Tela de Início.')
      return
    }
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') {
      setInstallPrompt(null)
      notify('Solicitação de instalação enviada.')
    }
  }

  async function saveSeasonSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !isAdmin) {
      notify('Somente a administração pode salvar as decisões da temporada.')
      return
    }
    setSeasonSetupSaving(true)
    const payload = {
      season_year: 2027,
      teams_duos_confirmed: seasonSetup.teams_duos_confirmed,
      kart_numbers_confirmed: seasonSetup.kart_numbers_confirmed,
      calendar_confirmed: seasonSetup.calendar_confirmed,
      scoring_system: seasonSetup.scoring_system.trim(),
      regulations: seasonSetup.regulations.trim(),
      tiebreakers: seasonSetup.tiebreakers.trim(),
      meeting_notes: seasonSetup.meeting_notes.trim(),
      updated_by: user?.id || null,
      updated_at: new Date().toISOString(),
    }
    const { error } = await supabase.from('season_setup').upsert(payload, { onConflict: 'season_year' })
    if (error) {
      notify('Não foi possível salvar a configuração: ' + error.message)
    } else {
      setSeasonSetup(current => ({ ...current, ...payload }))
      notify('Configuração da temporada 2027 salva.')
    }
    setSeasonSetupSaving(false)
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoginError('')
    if (!supabase) {
      setLoginError('O banco ainda não foi conectado. A configuração do Supabase está descrita no README.')
      return
    }
    setSaving(true)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      setLoginError('Não foi possível entrar. Confira seu e-mail e senha.')
    } else {
      const { data, error: roleError } = await supabase.rpc('is_admin')
      if (roleError || data !== true) {
        await supabase.auth.signOut()
        setLoginError('Esta conta ainda não foi autorizada como administradora.')
      } else {
        setIsAdmin(true)
        setShowLogin(false)
        setPassword('')
        notify('Acesso administrativo liberado.')
      }
    }
    setSaving(false)
  }

  async function toggleFanVote(driverId: string, reaction: 'like' | 'favorite') {
    if (!supabase || !fanVoterKey) {
      notify('A participação da torcida ficará disponível quando a conexão com o banco estiver ativa.')
      return
    }
    const voteKey = driverId + ':' + reaction
    setFanVotingKey(voteKey)
    const { data, error } = await supabase.rpc('toggle_driver_fan_vote', {
      p_driver_id: driverId,
      p_voter_key: fanVoterKey,
      p_reaction: reaction,
    })
    if (error) {
      notify('Não foi possível registrar sua participação: ' + error.message)
    } else {
      await loadFanStats()
      notify(data
        ? (reaction === 'like' ? 'Curtida registrada!' : 'Piloto adicionado aos seus favoritos!')
        : (reaction === 'like' ? 'Curtida removida.' : 'Piloto removido dos seus favoritos.'))
    }
    setFanVotingKey(null)
  }

  async function submitFanComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCommentError('')

    if (!supabase || !fanVoterKey) {
      setCommentError('A participação da torcida não está disponível no momento.')
      return
    }

    const normalizedName = normalizeFanDisplayName(commentDisplayName)
    const nameError = validateFanDisplayName(normalizedName)
    if (nameError) {
      setCommentError(nameError)
      return
    }

    const driverId = commentDriverId || drivers[0]?.id || ''
    if (!driverId) {
      setCommentError('Ainda não há pilotos cadastrados para receber comentários.')
      return
    }

    const body = commentBody.trim()
    if (body.length < 4 || body.length > 400) {
      setCommentError('O comentário deve ter entre 4 e 400 caracteres.')
      return
    }

    setCommentSubmitting(true)
    const { error } = await supabase.rpc('submit_fan_comment', {
      p_driver_id: driverId,
      p_voter_key: fanVoterKey,
      p_display_name: normalizedName,
      p_body: body,
    })
    if (error) {
      setCommentError(error.message)
    } else {
      setCommentDisplayName(normalizedName)
      window.localStorage.setItem('formula-clt-fan-display-name-v1', normalizedName)
      setCommentBody('')
      await loadFanComments()
      notify('Comentário publicado na torcida!')
    }
    setCommentSubmitting(false)
  }

  async function deleteFanComment(commentId: string) {
    if (!supabase || !isAdmin) return
    if (!window.confirm('Excluir este comentário da torcida?')) return
    const { error } = await supabase.from('fan_comments').delete().eq('id', commentId)
    if (error) notify('Não foi possível excluir o comentário: ' + error.message)
    else {
      await loadFanComments()
      notify('Comentário removido.')
    }
  }

  async function handleLogout() {
    if (supabase) await supabase.auth.signOut()
    setIsAdmin(false)
    setIsDrawingCircuitPath(false)
    setCircuitPathDraft([])
    notify('Sessão encerrada.')
  }

  async function addTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !teamName.trim()) return
    setSaving(true)
    const { error } = await supabase.from('teams').insert({ name: teamName.trim(), color: teamColor })
    setSaving(false)
    if (error) notify('Erro ao cadastrar equipe: ' + error.message)
    else {
      setTeamName('')
      await loadData()
      notify('Equipe cadastrada.')
    }
  }

  async function addDriver(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !driverName.trim() || !kartNumber.trim()) return
    setSaving(true)
    const { error } = await supabase.from('drivers').insert({
      full_name: driverName.trim(),
      kart_number: kartNumber.trim(),
      team_id: driverTeam || null,
    })
    setSaving(false)
    if (error) notify('Erro ao cadastrar piloto: ' + error.message)
    else {
      setDriverName('')
      setKartNumber('')
      setDriverTeam('')
      await loadData()
      notify('Piloto cadastrado.')
    }
  }

  async function changeDriverTeam(driverId: string, nextTeamId: string | null) {
    if (!supabase || !isAdmin) return

    const driver = drivers.find(item => item.id === driverId)
    if (!driver) {
      notify('Não foi possível localizar esse piloto. Atualize a página e tente novamente.')
      return
    }
    if (driver.team_id === nextTeamId) return

    const currentTeam = teams.find(team => team.id === driver.team_id)
    const nextTeam = teams.find(team => team.id === nextTeamId)

    if (nextTeamId && driver.team_id) {
      const confirmed = window.confirm(
        driver.full_name + ' já está na escuderia ' + (currentTeam?.name || 'outra equipe') +
        '. Deseja transferir o piloto para ' + (nextTeam?.name || 'a nova escuderia') + '?'
      )
      if (!confirmed) return
    }

    if (!nextTeamId) {
      const confirmed = window.confirm(
        'Deseja desvincular ' + driver.full_name + ' da escuderia ' +
        (currentTeam?.name || 'atual') + '? O cadastro e os resultados do piloto serão mantidos.'
      )
      if (!confirmed) return
    }

    setAssigningDriverId(driverId)
    try {
      const { error } = await supabase
        .from('drivers')
        .update({ team_id: nextTeamId })
        .eq('id', driverId)

      if (error) {
        notify('Não foi possível atualizar a escuderia: ' + error.message)
        return
      }

      setTeamDriverSelections(current => ({
        ...current,
        ...(driver.team_id ? { [driver.team_id]: '' } : {}),
        ...(nextTeamId ? { [nextTeamId]: '' } : {}),
      }))
      await loadData()

      if (nextTeam) {
        notify(
          currentTeam
            ? driver.full_name + ' transferido para ' + nextTeam.name + '.'
            : driver.full_name + ' vinculado à escuderia ' + nextTeam.name + '.'
        )
      } else {
        notify(driver.full_name + ' desvinculado da escuderia. O cadastro foi mantido.')
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Erro inesperado ao atualizar a escuderia.')
    } finally {
      setAssigningDriverId(null)
    }
  }

  function openNewsEditor(post?: NewsPost) {
    setEditingNewsId(post?.id || null)
    setNewsTitle(post?.title || '')
    setNewsCategory(post?.category || 'Comunicado')
    setNewsExcerpt(post?.excerpt || '')
    setNewsBody(post?.body || '')
    setNewsCoverImageUrl(post?.cover_image_url || '')
    setNewsCoverFile(null)
    setNewsPublishNow(post?.is_published ?? true)
    setNewsFeatured(post?.is_featured || false)
    setNewsEditorOpen(true)
  }

  function closeNewsEditor() {
    setNewsEditorOpen(false)
    setEditingNewsId(null)
    setNewsTitle('')
    setNewsCategory('Comunicado')
    setNewsExcerpt('')
    setNewsBody('')
    setNewsCoverImageUrl('')
    setNewsCoverFile(null)
    setNewsPublishNow(true)
    setNewsFeatured(false)
  }

  async function saveNewsPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !isAdmin) return

    const title = newsTitle.trim()
    const excerpt = newsExcerpt.trim()
    const body = newsBody.trim()
    if (!title || !excerpt || !body) {
      notify('Preencha o título, o resumo e o conteúdo da notícia.')
      return
    }

    if (newsCoverFile) {
      const allowedTypes = ['image/jpeg', 'image/png', 'image/webp']
      if (!allowedTypes.includes(newsCoverFile.type)) {
        notify('Escolha uma imagem JPG, PNG ou WEBP.')
        return
      }
      if (newsCoverFile.size > 5 * 1024 * 1024) {
        notify('A imagem da notícia deve ter no máximo 5 MB.')
        return
      }
    }

    const existingPost = newsPosts.find(post => post.id === editingNewsId)
    const now = new Date().toISOString()
    setNewsSaving(true)

    try {
      let coverUrl = newsCoverImageUrl.trim()
      if (newsCoverFile) {
        const extensionByType: Record<string, string> = {
          'image/jpeg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
        }
        const filePath = (user?.id || 'admin') + '/' + crypto.randomUUID() + '.' + extensionByType[newsCoverFile.type]
        const { error: uploadError } = await supabase.storage
          .from('news-covers')
          .upload(filePath, newsCoverFile, {
            cacheControl: '3600',
            contentType: newsCoverFile.type,
            upsert: false,
          })

        if (uploadError) {
          notify('Não foi possível enviar a imagem: ' + uploadError.message)
          return
        }

        coverUrl = supabase.storage.from('news-covers').getPublicUrl(filePath).data.publicUrl
      }

      const payload = {
        title,
        category: newsCategory,
        excerpt,
        body,
        cover_image_url: coverUrl || null,
        is_published: newsPublishNow,
        is_featured: newsPublishNow && newsFeatured,
        published_at: newsPublishNow ? existingPost?.published_at || now : null,
        created_by: existingPost?.created_by || user?.id || null,
        updated_at: now,
      }

      let saveError: string | null = null
      if (editingNewsId) {
        const { error } = await supabase.from('news_posts').update(payload).eq('id', editingNewsId)
        saveError = error?.message || null
      } else {
        const { error } = await supabase.from('news_posts').insert(payload)
        saveError = error?.message || null
      }

      if (saveError) {
        notify('Não foi possível salvar a publicação: ' + saveError)
      } else {
        await loadNews()
        setSelectedNewsPostId(null)
        closeNewsEditor()
        notify(newsPublishNow ? 'Publicação salva no portal.' : 'Rascunho salvo na administração.')
      }
    } catch (error) {
      notify(error instanceof Error ? 'Erro ao salvar notícia: ' + error.message : 'Ocorreu um erro ao salvar a notícia.')
    } finally {
      setNewsSaving(false)
    }
  }

  async function deleteNewsPost(postId: string) {
    if (!supabase || !isAdmin || !window.confirm('Excluir esta publicação permanentemente?')) return
    const { error } = await supabase.from('news_posts').delete().eq('id', postId)
    if (error) {
      notify('Não foi possível excluir a publicação: ' + error.message)
    } else {
      if (selectedNewsPostId === postId) setSelectedNewsPostId(null)
      await loadNews()
      notify('Publicação excluída.')
    }
  }

  async function updateDriverStat(id: string, field: 'points' | 'wins', rawValue: string) {
    if (!supabase) return
    const value = Number(rawValue)
    if (!Number.isFinite(value) || value < 0) {
      notify('Informe um número válido, igual ou maior que zero.')
      return
    }
    const updates = field === 'points' ? { points: Math.floor(value) } : { wins: Math.floor(value) }
    const { error } = await supabase.from('drivers').update(updates).eq('id', id)
    if (error) notify('Erro ao atualizar classificação: ' + error.message)
    else { await loadData(); notify(field === 'points' ? 'Pontuação atualizada.' : 'Vitórias atualizadas.') }
  }

  async function updateDriverKartNumber(driver: Driver, rawValue: string) {
    if (!supabase || !isAdmin) return
    const number = rawValue.trim()
    if (!/^[0-9]{1,3}$/.test(number)) {
      notify('Informe um número de kart com 1 a 3 dígitos.')
      return
    }

    setKartNumberSavingId(driver.id)
    const { error } = await supabase.rpc('update_driver_profile_with_kart', {
      p_driver_id: driver.id,
      p_access_code: null,
      p_kart_number: number,
      p_nickname: driver.nickname || '',
      p_bio: driver.bio || '',
      p_instagram_handle: driver.instagram_handle || '',
    })
    if (error) {
      notify('Não foi possível alterar o kart de ' + driver.full_name + ': ' + error.message)
    } else {
      await loadData()
      notify('Número do kart de ' + driver.full_name + ' atualizado para #' + number + '.')
    }
    setKartNumberSavingId(null)
  }

  async function updateDriverNationality(driver: Driver, nationalityCode: string) {
    if (!supabase || !isAdmin) return
    setNationalitySavingId(driver.id)
    const { error } = await supabase.rpc('update_driver_nationality', {
      p_driver_id: driver.id,
      p_access_code: null,
      p_nationality_code: nationalityCode || null,
    })
    if (error) {
      notify('Não foi possível atualizar a nacionalidade de ' + driver.full_name + ': ' + error.message)
    } else {
      await loadData()
      const country = getNationalityInfo(nationalityCode)
      notify(country
        ? 'Nacionalidade de ' + driver.full_name + ' definida como ' + country.name + '.'
        : 'Nacionalidade de ' + driver.full_name + ' removida.')
    }
    setNationalitySavingId(null)
  }

  async function removeDriver(id: string) {
    if (!supabase || !window.confirm('Remover este piloto do cadastro?')) return
    const { error } = await supabase.from('drivers').update({ active: false }).eq('id', id)
    if (error) notify('Erro ao remover piloto: ' + error.message)
    else { await loadData(); notify('Piloto removido da lista ativa.') }
  }

  async function removeTeam(id: string) {
    if (!supabase || !window.confirm('Remover esta equipe? Os pilotos vinculados ficarão sem equipe.')) return
    const { error } = await supabase.from('teams').delete().eq('id', id)
    if (error) notify('Erro ao remover equipe: ' + error.message)
    else { await loadData(); notify('Equipe removida.') }
  }

  async function uploadTeamImage(teamId: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !supabase || !isAdmin) return

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
    if (!allowedTypes.includes(file.type)) {
      notify('Use uma imagem PNG, JPG, WEBP ou SVG.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      notify('A imagem deve ter no máximo 5 MB.')
      return
    }

    const extensionByType: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'image/svg+xml': 'svg',
    }
    const filePath = teamId + '/' + Date.now() + '.' + extensionByType[file.type]
    setUploadingTeamId(teamId)

    const { error: uploadError } = await supabase.storage
      .from('team-logos')
      .upload(filePath, file, {
        cacheControl: '3600',
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      notify('Não foi possível enviar a imagem: ' + uploadError.message)
      setUploadingTeamId(null)
      return
    }

    const { data } = supabase.storage.from('team-logos').getPublicUrl(filePath)
    const { error: updateError } = await supabase
      .from('teams')
      .update({ image_url: data.publicUrl })
      .eq('id', teamId)

    if (updateError) {
      await supabase.storage.from('team-logos').remove([filePath])
      notify('A imagem foi enviada, mas não foi possível vinculá-la à equipe.')
    } else {
      await loadData()
      notify('Imagem da escuderia atualizada.')
    }
    setUploadingTeamId(null)
  }

  async function uploadTeamIcon(teamId: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !supabase || !isAdmin) return

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
    if (!allowedTypes.includes(file.type)) {
      notify('Use um mini-ícone PNG, JPG, WEBP ou SVG.')
      return
    }
    if (file.size > 1024 * 1024) {
      notify('O mini-ícone deve ter no máximo 1 MB.')
      return
    }

    const extensionByType: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
      'image/svg+xml': 'svg',
    }
    const filePath = teamId + '/icons/' + Date.now() + '.' + extensionByType[file.type]
    setUploadingTeamIconId(teamId)

    const { error: uploadError } = await supabase.storage
      .from('team-logos')
      .upload(filePath, file, {
        cacheControl: '3600',
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      notify('Não foi possível enviar o mini-ícone: ' + uploadError.message)
      setUploadingTeamIconId(null)
      return
    }

    const { data } = supabase.storage.from('team-logos').getPublicUrl(filePath)
    const { error: updateError } = await supabase
      .from('teams')
      .update({ icon_url: data.publicUrl })
      .eq('id', teamId)

    if (updateError) {
      await supabase.storage.from('team-logos').remove([filePath])
      notify('O ícone foi enviado, mas não foi possível vinculá-lo à escuderia.')
    } else {
      await loadData()
      notify('Mini-ícone da escuderia atualizado.')
    }
    setUploadingTeamIconId(null)
  }

  async function resetTeamIcon(teamId: string) {
    if (!supabase || !isAdmin) return
    const team = teams.find(item => item.id === teamId)
    if (!team?.icon_url) return
    if (!window.confirm('Restaurar o mini-ícone padrão de ' + team.name + '?')) return

    const { error } = await supabase
      .from('teams')
      .update({ icon_url: null })
      .eq('id', teamId)

    if (error) {
      notify('Não foi possível restaurar o ícone: ' + error.message)
    } else {
      await loadData()
      notify('Ícone padrão de ' + team.name + ' restaurado.')
    }
  }

  async function uploadDriverPhoto(driverId: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !supabase || !isAdmin) return

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      notify('Use uma foto PNG, JPG ou WEBP.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      notify('A foto deve ter no máximo 5 MB.')
      return
    }

    const extensionByType: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
    }
    const filePath = driverId + '/' + Date.now() + '.' + extensionByType[file.type]
    setUploadingDriverId(driverId)

    const { error: uploadError } = await supabase.storage
      .from('driver-photos')
      .upload(filePath, file, {
        cacheControl: '3600',
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      notify('Não foi possível enviar a foto: ' + uploadError.message)
      setUploadingDriverId(null)
      return
    }

    const { data } = supabase.storage.from('driver-photos').getPublicUrl(filePath)
    const { error: updateError } = await supabase
      .from('drivers')
      .update({ photo_url: data.publicUrl })
      .eq('id', driverId)

    if (updateError) {
      await supabase.storage.from('driver-photos').remove([filePath])
      notify('A foto foi enviada, mas não foi possível vinculá-la ao piloto.')
    } else {
      await loadData()
      notify('Foto do piloto atualizada.')
    }
    setUploadingDriverId(null)
  }

  async function saveRound(round: Round) {
    if (!supabase) return
    const { error } = await supabase.from('rounds').update({
      title: round.title,
      race_date: round.race_date || null,
      venue: round.venue || null,
      status: round.status,
    }).eq('id', round.id)
    if (error) notify('Erro ao atualizar etapa: ' + error.message)
    else { await loadData(); notify(round.title + ' atualizada.') }
  }

  function updateLocalRound(id: string, field: keyof Round, value: string) {
    setRounds(current => current.map(round => round.id === id ? { ...round, [field]: value } : round))
  }

  async function uploadCircuitMap(roundId: string, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !supabase || !isAdmin) return

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      notify('Envie o mapa como PNG, JPG ou WEBP.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      notify('A imagem do circuito deve ter no máximo 5 MB.')
      return
    }

    const extensionByType: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/webp': 'webp',
    }
    const filePath = 'circuits/' + roundId + '/map-' + Date.now() + '.' + extensionByType[file.type]
    setUploadingCircuitRoundId(roundId)

    const { error: uploadError } = await supabase.storage
      .from('team-logos')
      .upload(filePath, file, {
        cacheControl: '3600',
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      notify('Não foi possível enviar a imagem do circuito: ' + uploadError.message)
      setUploadingCircuitRoundId(null)
      return
    }

    const { data } = supabase.storage.from('team-logos').getPublicUrl(filePath)
    const { error: updateError } = await supabase
      .from('rounds')
      .update({ circuit_image_url: data.publicUrl, circuit_path: [] })
      .eq('id', roundId)

    if (updateError) {
      await supabase.storage.from('team-logos').remove([filePath])
      notify('A imagem foi enviada, mas não foi possível vinculá-la à etapa: ' + updateError.message)
    } else {
      setCircuitAnnotations([])
      setCircuitPathDraft([])
      setIsDrawingCircuitPath(false)
      await loadData()
      notify('Mapa do circuito publicado para esta etapa.')
    }
    setUploadingCircuitRoundId(null)
  }

  async function verifyCircuitPilotAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !circuitDriverId || !circuitPilotCode) {
      notify('Selecione seu cadastro e informe o código individual.')
      return
    }

    setCircuitPilotVerifying(true)
    const { data, error } = await supabase.rpc('verify_circuit_pilot_access', {
      p_driver_id: circuitDriverId,
      p_access_code: circuitPilotCode,
    })

    if (error || data !== true) {
      setCircuitPilotVerified(false)
      notify(error ? 'Não foi possível validar o acesso: ' + error.message : 'Código inválido. Confira com a organização.')
    } else {
      setCircuitPilotVerified(true)
      const driver = drivers.find(item => item.id === circuitDriverId)
      setPilotProfileKartNumber(driver?.kart_number || '00')
      setPilotProfileNickname(driver?.nickname || '')
      setPilotProfileBio(driver?.bio || '')
      setPilotProfileInstagram(driver?.instagram_handle || '')
      notify('Acesso de piloto liberado. Seu perfil e a área interativa estão disponíveis.')
    }
    setCircuitPilotVerifying(false)
  }

  function logoutCircuitPilot() {
    setCircuitPilotVerified(false)
    setCircuitDriverId('')
    setCircuitPilotCode('')
    setCircuitAnnotationPoint(null)
    setCircuitDescription('')
    setCircuitSpeed('')
    setPilotProfileKartNumber('00')
    setPilotProfileNickname('')
    setPilotProfileBio('')
    setPilotProfileInstagram('')
    setPilotProfileNationality('')
    notify('Sessão de piloto encerrada.')
  }

  async function publishGalleryMedia(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !circuitPilotVerified || !circuitDriverId || !circuitPilotCode) {
      notify('Entre na Área do Piloto com seu código individual para publicar na galeria.')
      return
    }

    const file = galleryFile
    if (!file) {
      notify('Selecione uma foto ou vídeo antes de publicar.')
      return
    }

    const mediaType = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : ''
    const maxBytes = mediaType === 'image' ? 10 * 1024 * 1024 : 50 * 1024 * 1024
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
    if (!mediaType || !allowedTypes.includes(file.type.toLowerCase())) {
      notify('Formato não permitido. Use JPG, PNG, WEBP, GIF, MP4 ou WEBM.')
      return
    }
    if (file.size < 16 || file.size > maxBytes) {
      notify(mediaType === 'image' ? 'As fotos podem ter até 10 MB.' : 'Os vídeos podem ter até 50 MB.')
      return
    }

    setGalleryUploading(true)
    try {
      const { data: uploadTicket, error: ticketError } = await supabase.functions.invoke('pilot-race-gallery', {
        body: {
          action: 'prepare',
          driverId: circuitDriverId,
          accessCode: circuitPilotCode,
          fileName: file.name,
          contentType: file.type.toLowerCase(),
          fileSize: file.size,
        },
      })

      if (ticketError || uploadTicket?.ok !== true || !uploadTicket.path || !uploadTicket.token) {
        let message = uploadTicket?.error || ticketError?.message || 'Não foi possível preparar o envio.'
        try {
          const response = (ticketError as { context?: Response } | null)?.context
          if (response) {
            const payload = await response.clone().json()
            if (typeof payload.error === 'string') message = payload.error
          }
        } catch {
          // Preserve the fallback message if the response is not JSON.
        }
        notify(message)
        return
      }

      const { error: storageError } = await supabase.storage
        .from('race-gallery')
        .uploadToSignedUrl(uploadTicket.path, uploadTicket.token, file, {
          contentType: file.type.toLowerCase(),
          cacheControl: '3600',
        })

      if (storageError) {
        notify('Não foi possível enviar o arquivo: ' + storageError.message)
        return
      }

      const { data: finalResult, error: finalError } = await supabase.functions.invoke('pilot-race-gallery', {
        body: {
          action: 'finalize',
          driverId: circuitDriverId,
          accessCode: circuitPilotCode,
          storagePath: uploadTicket.path,
          mediaType,
          contentType: file.type.toLowerCase(),
          fileName: file.name,
          caption: galleryCaption,
        },
      })

      if (finalError || finalResult?.ok !== true) {
        let message = finalResult?.error || finalError?.message || 'O arquivo foi enviado, mas não foi possível publicá-lo.'
        try {
          const response = (finalError as { context?: Response } | null)?.context
          if (response) {
            const payload = await response.clone().json()
            if (typeof payload.error === 'string') message = payload.error
          }
        } catch {
          // Keep the server message when available.
        }
        notify(message)
        return
      }

      setGalleryFile(null)
      setGalleryCaption('')
      await loadGallery()
      notify('Mídia publicada na Galeria da Corrida!')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Ocorreu um erro ao publicar a mídia.')
    } finally {
      setGalleryUploading(false)
    }
  }

  function generateCircuitPilotCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    const bytes = new Uint8Array(14)
    window.crypto.getRandomValues(bytes)
    setCircuitAccessCode(Array.from(bytes, value => alphabet[value % alphabet.length]).join(''))
  }

  async function saveCircuitPilotAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !isAdmin) return
    if (!circuitAccessDriverId) {
      notify('Selecione o piloto que receberá o acesso.')
      return
    }
    if (!/^[A-Za-z0-9_-]{8,24}$/.test(circuitAccessCode)) {
      notify('Use um código de 8 a 24 caracteres, sem espaços.')
      return
    }

    setCircuitAccessSaving(true)
    const { error } = await supabase.rpc('set_driver_circuit_access', {
      p_driver_id: circuitAccessDriverId,
      p_access_code: circuitAccessCode,
    })

    if (error) {
      notify('Não foi possível configurar o acesso: ' + error.message)
    } else {
      const pilot = drivers.find(driver => driver.id === circuitAccessDriverId)
      notify('Código individual definido para ' + (pilot?.full_name || 'o piloto') + '. Compartilhe-o em particular.')
    }
    setCircuitAccessSaving(false)
  }

  async function handleRacePdfSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    setRaceImportFile(file)
    setRaceImportRows([])
    setRaceImportHash('')
    setRaceImportTitle('')
    setRaceImportPages(0)
    setRaceImportError('')
    setRaceImportParsing(true)

    try {
      const parsed = await parseLapTimePdf(file)
      const fileHash = await sha256File(file)
      const mappedRows: RaceImportRow[] = parsed.rows.map(row => {
        const byKart = drivers.find(driver => driver.kart_number.trim().toLowerCase() === row.kartNumber.trim().toLowerCase())
        const byName = drivers.find(driver => normalizeDriverMatch(driver.full_name) === normalizeDriverMatch(row.reportedDriverName))
        return { ...row, driverId: (byKart || byName)?.id || '' }
      })

      setRaceImportRows(mappedRows)
      setRaceImportHash(fileHash)
      setRaceImportTitle(parsed.reportTitle)
      setRaceImportPages(parsed.pageCount)
      if (parsed.sessionHint !== 'other') {
        setRaceImportKind(parsed.sessionHint)
        setRaceImportName(parsed.sessionHint === 'qualifying'
          ? 'Classificação'
          : parsed.sessionHint === 'practice'
            ? 'Treino'
            : 'Corrida')
      } else if (parsed.reportTitle) {
        setRaceImportName(parsed.reportTitle.slice(0, 80))
      }
      notify('PDF analisado: ' + parsed.rows.length + ' resultados reconhecidos. Confira o vínculo de cada piloto.')
    } catch (error) {
      setRaceImportFile(null)
      setRaceImportError(error instanceof Error ? error.message : 'Não foi possível analisar o PDF.')
    } finally {
      setRaceImportParsing(false)
    }
  }

  function updateRaceImportDriver(rowIndex: number, driverId: string) {
    setRaceImportRows(current => current.map((row, index) => index === rowIndex ? { ...row, driverId } : row))
  }

  async function publishRacePdfImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !isAdmin || !raceImportFile || !raceImportHash || !raceImportRoundId) return
    if (raceImportRows.length === 0) {
      setRaceImportError('Analise um PDF válido antes de confirmar a importação.')
      return
    }
    const mappedIds = raceImportRows.map(row => row.driverId)
    if (mappedIds.some(id => !id) || new Set(mappedIds).size !== mappedIds.length) {
      setRaceImportError('Associe cada linha a um piloto e não selecione o mesmo piloto duas vezes.')
      return
    }
    if (raceImportName.trim().length < 2 || raceImportName.trim().length > 80) {
      setRaceImportError('O nome da sessão deve ter entre 2 e 80 caracteres.')
      return
    }

    setRaceImportSaving(true)
    setRaceImportError('')

    const { data: existing, error: duplicateCheckError } = await supabase
      .from('race_sessions')
      .select('id')
      .eq('round_id', raceImportRoundId)
      .eq('report_sha256', raceImportHash)
      .maybeSingle()

    if (duplicateCheckError) {
      setRaceImportError('Não foi possível verificar duplicidade: ' + duplicateCheckError.message)
      setRaceImportSaving(false)
      return
    }
    if (existing) {
      setRaceImportError('Este mesmo PDF já foi importado para a etapa selecionada.')
      setRaceImportSaving(false)
      return
    }

    const storagePath = raceImportRoundId + '/' + raceImportHash + '.pdf'
    const { error: uploadError } = await supabase.storage
      .from('race-reports')
      .upload(storagePath, raceImportFile, {
        cacheControl: '3600',
        contentType: 'application/pdf',
        upsert: false,
      })

    if (uploadError) {
      setRaceImportError('Não foi possível guardar o PDF original: ' + uploadError.message)
      setRaceImportSaving(false)
      return
    }

    const payload = raceImportRows.map(row => ({
      driver_id: row.driverId,
      position: row.position,
      is_classified: row.isClassified,
      reported_kart_number: row.kartNumber,
      reported_driver_name: row.reportedDriverName,
      best_lap_number: row.bestLapNumber,
      best_lap_ms: row.bestLapMs,
      laps_completed: row.lapsCompleted,
      total_time_ms: row.totalTimeMs,
      gap_to_leader_ms: row.gapToLeaderMs,
      gap_to_next_ms: row.gapToNextMs,
      average_speed_kmh: row.averageSpeedKmh,
    }))

    const { error: publishError } = await supabase.rpc('publish_laptime_import', {
      p_round_id: raceImportRoundId,
      p_session_name: raceImportName.trim(),
      p_session_kind: raceImportKind,
      p_report_title: raceImportTitle || raceImportFile.name.replace(/\.pdf$/i, ''),
      p_report_file_name: raceImportFile.name.slice(0, 220),
      p_report_storage_path: storagePath,
      p_report_sha256: raceImportHash,
      p_results: payload,
    })

    if (publishError) {
      await supabase.storage.from('race-reports').remove([storagePath])
      setRaceImportError('Não foi possível publicar os resultados: ' + publishError.message)
      setRaceImportSaving(false)
      return
    }

    setShowRaceImport(false)
    setRaceImportFile(null)
    setRaceImportHash('')
    setRaceImportTitle('')
    setRaceImportRows([])
    setRaceImportPages(0)
    setRaceImportError('')
    await loadRaceAnalytics()
    notify('Relatório importado! O desempenho já foi atualizado na visão geral.')
    setRaceImportSaving(false)
  }

  async function uploadOwnPilotPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || pilotPhotoUploading) return
    if (!supabase || !circuitPilotVerified || !circuitDriverId || !circuitPilotCode) {
      notify('Entre novamente com seu código individual para trocar a foto.')
      return
    }

    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp']
    if (!allowedTypes.includes(file.type)) {
      notify('Use uma foto PNG, JPG ou WEBP.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      notify('A foto deve ter no máximo 5 MB.')
      return
    }

    setPilotPhotoUploading(true)
    try {
      const body = new FormData()
      body.append('driverId', circuitDriverId)
      body.append('accessCode', circuitPilotCode)
      body.append('photo', file, file.name)

      const { data, error } = await supabase.functions.invoke('pilot-profile-photo', { body })
      if (error) {
        let message = error.message || 'Não foi possível enviar sua foto.'
        try {
          const response = (error as { context?: Response }).context
          if (response) {
            const payload = await response.clone().json()
            if (typeof payload.error === 'string') message = payload.error
          }
        } catch {
          // Keep the SDK error message when the response is not JSON.
        }
        if (/429|aguarde.*45 segundos/i.test(message)) {
          notify('Sua foto foi recebida recentemente. Aguarde 45 segundos antes de tentar novamente.')
        } else {
          notify(message)
        }
        return
      }
      if (data?.ok !== true) {
        notify(typeof data?.error === 'string' ? data.error : 'Não foi possível atualizar sua foto.')
        return
      }
      await loadData()
      notify('Sua foto de perfil foi atualizada!')
    } catch (uploadError) {
      console.error('Pilot profile photo upload failed:', uploadError)
      notify('Não foi possível concluir o envio. Confira sua conexão e tente novamente.')
    } finally {
      setPilotPhotoUploading(false)
    }
  }

  async function savePilotPublicProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !circuitPilotVerified || !circuitDriverId || !circuitPilotCode) {
      notify('Entre novamente com seu código individual para editar o perfil.')
      return
    }

    const kartNumberValue = pilotProfileKartNumber.trim()
    const nickname = pilotProfileNickname.trim()
    const bio = pilotProfileBio.trim()
    const instagram = pilotProfileInstagram.trim().replace(/^@/, '')

    if (!/^[0-9]{1,3}$/.test(kartNumberValue)) {
      notify('O número do kart deve ter de 1 a 3 dígitos.')
      return
    }
    if (nickname && (nickname.length < 2 || nickname.length > 24)) {
      notify('O apelido deve ter de 2 a 24 caracteres.')
      return
    }
    if (bio.length > 500) {
      notify('A biografia pode ter no máximo 500 caracteres.')
      return
    }
    if (instagram && !/^[A-Za-z0-9._]{1,30}$/.test(instagram)) {
      notify('Informe somente seu usuário do Instagram, sem URL.')
      return
    }

    setPilotProfileSaving(true)
    const { error } = await supabase.rpc('update_driver_profile_with_kart', {
      p_driver_id: circuitDriverId,
      p_access_code: circuitPilotCode,
      p_kart_number: kartNumberValue,
      p_nickname: nickname,
      p_bio: bio,
      p_instagram_handle: instagram,
    })

    if (error) {
      notify('Não foi possível salvar seu perfil: ' + error.message)
    } else {
      const { error: nationalityError } = await supabase.rpc('update_driver_nationality', {
        p_driver_id: circuitDriverId,
        p_access_code: circuitPilotCode,
        p_nationality_code: pilotProfileNationality || null,
      })
      await loadData()
      if (nationalityError) {
        notify('Os demais dados foram salvos, mas não foi possível atualizar sua nacionalidade: ' + nationalityError.message)
      } else {
        notify('Perfil, número do kart e nacionalidade atualizados!')
      }
    }
    setPilotProfileSaving(false)
  }

  function handleCircuitMapClick(event: ReactMouseEvent<HTMLDivElement>) {
    if (!selectedCircuitRound?.circuit_image_url) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const point = {
      x: Math.max(0, Math.min(100, Number((((event.clientX - rect.left) / rect.width) * 100).toFixed(2)))),
      y: Math.max(0, Math.min(100, Number((((event.clientY - rect.top) / rect.height) * 100).toFixed(2)))),
    }

    if (isDrawingCircuitPath && isAdmin) {
      setCircuitPathDraft(current => [...current, point])
      return
    }
    if (!circuitPilotVerified || !circuitDriverId) {
      notify('Somente pilotos com código individual podem criar marcações.')
      return
    }

    setCircuitAnnotationPoint(point)
    setActiveCircuitAnnotationId('')
  }

  async function saveCircuitPath() {
    if (!supabase || !isAdmin || !selectedCircuitRound) return
    if (circuitPathDraft.length < 2) {
      notify('Marque pelo menos dois pontos para desenhar o traçado.')
      return
    }

    const path = circuitPathDraft as unknown as NonNullable<Json>
    const { error } = await supabase
      .from('rounds')
      .update({ circuit_path: path })
      .eq('id', selectedCircuitRound.id)

    if (error) {
      notify('Não foi possível salvar o traçado: ' + error.message)
    } else {
      await loadData()
      setIsDrawingCircuitPath(false)
      notify('Traçado do circuito salvo.')
    }
  }

  async function clearCircuitPath() {
    if (!supabase || !isAdmin || !selectedCircuitRound) return
    if (!window.confirm('Deseja remover o traçado desenhado sobre o mapa?')) return
    const { error } = await supabase
      .from('rounds')
      .update({ circuit_path: [] })
      .eq('id', selectedCircuitRound.id)

    if (error) notify('Não foi possível remover o traçado: ' + error.message)
    else {
      await loadData()
      setCircuitPathDraft([])
      setIsDrawingCircuitPath(false)
      notify('Traçado removido. A imagem do circuito foi mantida.')
    }
  }

  async function submitCircuitAnnotation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !fanVoterKey || !selectedCircuitRound || !circuitAnnotationPoint) return

    if (!circuitPilotVerified || !circuitDriverId || !circuitPilotCode) {
      notify('Entre com seu código individual de piloto antes de publicar.')
      return
    }
    const description = circuitDescription.trim()
    if (description.length < 4 || description.length > 240) {
      notify('A descrição deve ter entre 4 e 240 caracteres.')
      return
    }
    const speedValue = circuitAnnotationType === 'speed' ? Number(circuitSpeed) : undefined
    if (circuitAnnotationType === 'speed' && (!Number.isInteger(speedValue) || (speedValue as number) < 5 || (speedValue as number) > 150)) {
      notify('Informe um pico de velocidade entre 5 e 150 km/h.')
      return
    }

    setCircuitSubmitting(true)
    const { error } = await supabase.rpc('submit_circuit_annotation', {
      p_round_id: selectedCircuitRound.id,
      p_driver_id: circuitDriverId,
      p_access_code: circuitPilotCode,
      p_voter_key: fanVoterKey,
      p_annotation_type: circuitAnnotationType,
      p_x_pct: circuitAnnotationPoint.x,
      p_y_pct: circuitAnnotationPoint.y,
      p_description: description,
      ...(circuitAnnotationType === 'speed' ? { p_speed_kmh: speedValue as number } : {}),
    })

    if (error) {
      notify('Não foi possível publicar a marcação: ' + error.message)
    } else {
      setCircuitAnnotationPoint(null)
      setCircuitDescription('')
      setCircuitSpeed('')
      await loadCircuitAnnotations()
      notify('Marcação publicada no mapa para todos os visitantes.')
    }
    setCircuitSubmitting(false)
  }

  async function deleteCircuitAnnotation(annotationId: string) {
    if (!supabase || !isAdmin) return
    if (!window.confirm('Remover esta marcação do mapa?')) return
    const { error } = await supabase
      .from('circuit_annotations')
      .delete()
      .eq('id', annotationId)

    if (error) {
      notify('Não foi possível remover a marcação: ' + error.message)
    } else {
      setActiveCircuitAnnotationId('')
      await loadCircuitAnnotations()
      notify('Marcação removida.')
    }
  }

  function navigate(page: Page) {
    setActivePage(page)
    setMobileOpen(false)
  }

  function openRaceCenterRound(roundId: string) {
    setSelectedRaceCenterRoundId(roundId)
    navigate('race-center')
  }

  function openRaceCenterCircuit(roundId: string) {
    setSelectedCircuitRoundId(roundId)
    setCalendarTab('circuit')
    navigate('calendar')
  }

  function openDriverProfile(driverId: string) {
    setSelectedProfile({ kind: 'driver', id: driverId })
    navigate('profile')
  }

  function openTeamProfile(teamId: string) {
    setSelectedProfile({ kind: 'team', id: teamId })
    navigate('profile')
  }

  function closeProfile() {
    setSelectedProfile(null)
    navigate('people')
  }

  function selectCircuitPilot(driverId: string) {
    setCircuitDriverId(driverId)
    setCircuitPilotCode('')
    setCircuitPilotVerified(false)
    const driver = drivers.find(item => item.id === driverId)
    setPilotProfileKartNumber(driver?.kart_number || '00')
    setPilotProfileNickname(driver?.nickname || '')
    setPilotProfileBio(driver?.bio || '')
    setPilotProfileInstagram(driver?.instagram_handle || '')
    setPilotProfileNationality(driver?.nationality_code || '')
    setCircuitAnnotationPoint(null)
  }

  const navItems = [
    { page: 'overview' as Page, label: 'Visão geral', icon: Gauge },
    { page: 'standings' as Page, label: 'Classificação', icon: Trophy },
    { page: 'race-center' as Page, label: 'Central de corridas', icon: Flag },
    { page: 'people' as Page, label: 'Pilotos & equipes', icon: Users },
    { page: 'pilot' as Page, label: 'Área do Piloto', icon: UserRound },
    { page: 'calendar' as Page, label: 'Calendário', icon: CalendarDays },
    { page: 'fans' as Page, label: 'Torcida', icon: Heart },
    { page: 'gallery' as Page, label: 'Galeria', icon: Images },
    { page: 'season-setup' as Page, label: 'Temporada 2027', icon: ClipboardCheck },
  ]

  return (
    <div className="app-shell">
      <aside className={'sidebar ' + (mobileOpen ? 'sidebar-open' : '')}>
        <div className="brand">
          <div className="brand-mark"><span className="brand-f1-mark" aria-label="F1">F1</span></div>
          <div><div className="brand-name">FÓRMULA <span>CLT</span></div><div className="brand-season">TEMPORADA 2027</div></div>
          <button className="mobile-close" onClick={() => setMobileOpen(false)} aria-label="Fechar menu"><X /></button>
        </div>
        <div className="season-pill"><span className="live-dot" /> CAMPEONATO 2027 <ChevronDown size={14} /></div>
        <div className="nav-caption">CAMPEONATO</div>
        <nav>
          {navItems.map(({ page, label, icon: Icon }) => (
            <button key={page} className={'nav-link ' + (activePage === page ? 'active' : '')} onClick={() => navigate(page)}>
              <Icon size={18} /><span>{label}</span>{page === 'standings' && <span className="nav-tag">2027</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="admin-card" onClick={() => isAdmin ? handleLogout() : setShowLogin(true)}>
            <div className="admin-icon"><Shield size={17} /></div>
            <div><strong>{isAdmin ? 'Sair da administração' : 'Área administrativa'}</strong><span>{isAdmin ? 'Sessão ativa' : 'Acesso restrito'}</span></div>
            {isAdmin ? <LogOut size={15} /> : <ArrowUpRight size={15} />}
          </button>
          <div className="sidebar-footer"><span className="footer-square" /> FÓRMULA CLT <span>© 2027</span></div>
        </div>
      </aside>

      {mobileOpen && <button className="backdrop" onClick={() => setMobileOpen(false)} aria-label="Fechar menu" />}
      <main className="main">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Abrir menu"><Menu /></button>
          <div className="breadcrumb">CAMPEONATO <span>/</span> <b>{activePage === 'profile' ? (selectedProfile?.kind === 'team' ? 'PERFIL DA ESCUDERIA' : 'PERFIL DO PILOTO') : navItems.find(item => item.page === activePage)?.label.toUpperCase()}</b></div>
          <div className="topbar-right">
            {demoMode && <span className="mode-label">MODO DE CONFIGURAÇÃO</span>}
            {isAdmin && <span className="admin-session"><Shield size={13} /> ADMIN</span>}
            {circuitPilotVerified && activePilotProfile && <span className="admin-session pilot-topbar-session"><UserRound size={13} /> PILOTO · {activePilotProfile.full_name.toUpperCase()}</span>}
            {!isAdmin && !circuitPilotVerified && <span className="public-session">PÚBLICO</span>}
            <span className="season-label">TEMPORADA 2027</span><div className="avatar">CLT</div>
          </div>
        </header>

        <div className="content">
          {activePage === 'overview' && (
            <>
              <section className="hero">
                <div className="hero-copy">
                  <div className="eyebrow"><span /> PORTAL OFICIAL · TEMPORADA 2027</div>
                  <h1>O GRID EM<br /><em>DESTAQUE.</em></h1>
                  <p>Notícias, comunicados, bastidores e tudo o que movimenta a temporada 2027 da Fórmula CLT.</p>
                  <div className="hero-actions"><button onClick={() => navigate('standings')} className="primary-btn">VER CLASSIFICAÇÃO <ArrowUpRight size={16} /></button><button className="text-btn" onClick={() => navigate('calendar')}>CALENDÁRIO <span>↗</span></button><button className="text-btn" onClick={() => navigate('race-center')}>CENTRAL DE CORRIDAS <span>↗</span></button><button className="text-btn" onClick={() => { setPeopleTab('duels'); navigate('people') }}>DUELO DE PILOTOS <ArrowLeftRight size={14} /></button></div>
                </div>
                <div className="hero-visual hero-video-visual">
                  <div className="hero-video-frame">
                    <video
                      className="hero-kart-video"
                      autoPlay
                      muted
                      loop
                      playsInline
                      preload="metadata"
                      aria-label="Vídeo bem-humorado de uma corrida de kart da Fórmula CLT"
                    >
                      <source src={import.meta.env.BASE_URL + 'grid-kart-loop-web.mp4'} type="video/mp4" />
                    </video>
                    <div className="hero-video-badge"><span /> KARTS EM AÇÃO</div>
                    <div className="hero-video-caption"><strong>TÁ TRANQUILO! 😎</strong><small>FÓRMULA CLT · KART RACING</small></div>
                  </div>
                </div>
                <div className="hero-stamp">F<br />CLT</div>
              </section>

              <section className="panel pwa-install-banner">
                <div className="pwa-install-icon"><img src={import.meta.env.BASE_URL + 'pwa-icon.svg'} alt="" /></div>
                <div className="pwa-install-copy">
                  <div className="section-kicker">FÓRMULA CLT NO SEU DISPOSITIVO</div>
                  <h3>LEVE O GRID <span>COM VOCÊ.</span></h3>
                  <p>Instale o app para abrir o campeonato direto da tela inicial. Classificação, calendário e notícias continuam usando os mesmos dados do site.</p>
                  <small>O acesso aos dados e às funções administrativas exige conexão com a internet.</small>
                </div>
                <button type="button" className="pwa-install-button" onClick={installApp} disabled={appInstalled}>
                  {appInstalled ? <Check size={15} /> : <Download size={15} />}
                  {appInstalled ? 'APP INSTALADO' : 'INSTALAR APP'}
                </button>
              </section>

              <section className="section-heading"><div><div className="section-kicker">VISÃO GERAL · TEMPORADA 2027</div><h2>O CAMPEONATO EM NÚMEROS</h2></div><div className="updated"><span /> {demoMode ? 'AGUARDANDO CONEXÃO DO BANCO' : 'DADOS DO CAMPEONATO'}</div></section>
              <section className="stats-grid">
                <article className="stat-card"><div className="stat-top"><span>PILOTOS INSCRITOS</span><Users size={17} /></div><div className="stat-value">{drivers.length}<small> pilotos</small></div><div className="stat-foot">Cadastros ativos</div></article>
                <article className="stat-card"><div className="stat-top"><span>ETAPAS NO CALENDÁRIO</span><CalendarDays size={17} /></div><div className="stat-value">{rounds.length}<small> etapas</small></div><div className="stat-foot">Temporada 2027</div></article>
                <article className="stat-card"><div className="stat-top"><span>LÍDER DO CAMPEONATO</span><Trophy size={17} /></div><div className="stat-value stat-name">{leader?.full_name || 'A definir'}</div><div className="stat-foot">{leader ? leader.points + ' pontos' : 'Aguardando primeira corrida'}</div></article>
                <article className="stat-card"><div className="stat-top"><span>PRÓXIMA ETAPA</span><Flag size={17} /></div><div className="stat-value">{nextRound ? String(nextRound.round_number).padStart(2, '0') : '—'}<small> / 12</small></div><div className="stat-foot">{nextRound?.race_date ? new Date(nextRound.race_date + 'T00:00:00').toLocaleDateString('pt-BR') : 'Data a definir'}</div></article>
              </section>


              <section className="newsroom-section" id="newsroom">
                <div className="newsroom-heading">
                  <div>
                    <div className="section-kicker">REDAÇÃO FÓRMULA CLT</div>
                    <h2>NOTÍCIAS <span>&amp; DESTAQUES</span></h2>
                    <p>Comunicados oficiais, novidades do grid e atualizações da temporada.</p>
                  </div>
                  {isAdmin && (
                    <button type="button" className="newsroom-create-btn" onClick={() => openNewsEditor()}>
                      <Plus size={15} /> NOVA PUBLICAÇÃO
                    </button>
                  )}
                </div>

                {isAdmin && newsEditorOpen && (
                  <section className="panel newsroom-editor-panel">
                    <div className="newsroom-editor-heading">
                      <div>
                        <div className="section-kicker">PAINEL DA ORGANIZAÇÃO</div>
                        <h3>{editingNewsId ? 'EDITAR' : 'NOVA'} <span>PUBLICAÇÃO</span></h3>
                      </div>
                      <button type="button" className="newsroom-close-btn" onClick={closeNewsEditor} aria-label="Fechar editor"><X size={17} /></button>
                    </div>
                    <form className="newsroom-editor-form" onSubmit={saveNewsPost}>
                      <label className="newsroom-field newsroom-field-wide">
                        TÍTULO
                        <input value={newsTitle} onChange={event => setNewsTitle(event.target.value)} maxLength={140} minLength={5} placeholder="Ex.: Calendário da temporada confirmado" required />
                      </label>
                      <label className="newsroom-field">
                        CATEGORIA
                        <select value={newsCategory} onChange={event => setNewsCategory(event.target.value as NewsPost['category'])}>
                          <option value="Comunicado">Comunicado</option>
                          <option value="Temporada">Temporada</option>
                          <option value="Etapa">Etapa</option>
                          <option value="Bastidores">Bastidores</option>
                          <option value="Escuderia">Escuderia</option>
                        </select>
                      </label>
                      <label className="newsroom-field">
                        IMAGEM DA NOTÍCIA
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={event => setNewsCoverFile(event.target.files?.[0] || null)}
                          disabled={newsSaving}
                        />
                        <small>{newsCoverFile ? 'Imagem selecionada: ' + newsCoverFile.name : newsCoverImageUrl ? 'A imagem atual será mantida. Escolha outra para substituir.' : 'Escolha uma foto do computador ou celular · JPG, PNG ou WEBP · até 5 MB.'}</small>
                        {newsCoverImageUrl && !newsCoverFile && (
                          <img src={newsCoverImageUrl} alt="Imagem de capa atual" style={{ display: 'block', width: '100%', maxHeight: 150, objectFit: 'cover', borderRadius: 10, marginTop: 8 }} />
                        )}
                      </label>
                      <label className="newsroom-field newsroom-field-wide">
                        RESUMO
                        <textarea value={newsExcerpt} onChange={event => setNewsExcerpt(event.target.value)} minLength={10} maxLength={320} rows={2} placeholder="Uma chamada curta para aparecer no portal." required />
                        <small>{newsExcerpt.length}/320 caracteres</small>
                      </label>
                      <label className="newsroom-field newsroom-field-wide">
                        CONTEÚDO DA PUBLICAÇÃO
                        <textarea value={newsBody} onChange={event => setNewsBody(event.target.value)} minLength={20} maxLength={8000} rows={6} placeholder="Escreva aqui o comunicado ou a notícia oficial." required />
                        <small>{newsBody.length}/8000 caracteres</small>
                      </label>
                      <div className="newsroom-editor-options">
                        <label><input type="checkbox" checked={newsPublishNow} onChange={event => setNewsPublishNow(event.target.checked)} /> PUBLICAR NO SITE</label>
                        <label><input type="checkbox" checked={newsFeatured} onChange={event => setNewsFeatured(event.target.checked)} disabled={!newsPublishNow} /> DESTACAR NA CAPA</label>
                      </div>
                      <div className="newsroom-editor-actions">
                        <button type="button" className="newsroom-cancel-btn" onClick={closeNewsEditor} disabled={newsSaving}>CANCELAR</button>
                        <button type="submit" className="newsroom-save-btn" disabled={newsSaving}>{newsSaving ? 'SALVANDO...' : newsPublishNow ? 'PUBLICAR NOTÍCIA' : 'SALVAR RASCUNHO'} <ArrowUpRight size={15} /></button>
                      </div>
                    </form>
                  </section>
                )}

                {newsLoading && newsPosts.length === 0 ? (
                  <div className="panel newsroom-empty"><Activity size={22} /><strong>CARREGANDO AS PUBLICAÇÕES...</strong></div>
                ) : featuredNewsPost ? (
                  <div className="newsroom-layout">
                    <article className="panel newsroom-featured-card">
                      <div className="newsroom-featured-visual">
                        {featuredNewsPost.cover_image_url
                          ? <img src={featuredNewsPost.cover_image_url} alt="" loading="lazy" />
                          : <div className="newsroom-cover-placeholder"><span>CLT</span><b>2027</b><i>FORMULA CLT</i></div>}
                        <span className="newsroom-featured-ribbon">DESTAQUE</span>
                      </div>
                      <div className="newsroom-featured-copy">
                        <div className="newsroom-meta"><span>{featuredNewsPost.category}</span><time>{formatNewsDate(featuredNewsPost.published_at)}</time></div>
                        <h3>{featuredNewsPost.title}</h3>
                        <p>{featuredNewsPost.excerpt}</p>
                        <div className="newsroom-card-actions">
                          <button type="button" className="newsroom-read-btn" onClick={() => setSelectedNewsPostId(selectedNewsPostId === featuredNewsPost.id ? null : featuredNewsPost.id)}>
                            {selectedNewsPostId === featuredNewsPost.id ? 'FECHAR PUBLICAÇÃO' : 'LER PUBLICAÇÃO'} <ArrowUpRight size={14} />
                          </button>
                        </div>
                      </div>
                    </article>
                    <aside className="panel newsroom-feed-panel">
                      <div className="newsroom-feed-heading">
                        <div><div className="section-kicker">NO PADDOCK</div><h3>MAIS <span>RECENTES</span></h3></div>
                        <Newspaper size={20} />
                      </div>
                      {latestNewsPosts.length ? latestNewsPosts.map(post => (
                        <button type="button" className={'newsroom-feed-item ' + (selectedNewsPostId === post.id ? 'selected' : '')} key={post.id} onClick={() => setSelectedNewsPostId(selectedNewsPostId === post.id ? null : post.id)}>
                          <span>{post.category} · {formatNewsDate(post.published_at)}</span>
                          <strong>{post.title}</strong>
                          <small>{post.excerpt}</small>
                        </button>
                      )) : <div className="newsroom-feed-empty">Novas publicações oficiais aparecerão aqui.</div>}
                    </aside>
                  </div>
                ) : (
                  <div className="panel newsroom-empty">
                    <div className="newsroom-empty-icon"><Megaphone size={25} /></div>
                    <div>
                      <strong>O PORTAL ESTÁ PRONTO PARA AS NOVIDADES.</strong>
                      <p>Assim que a organização publicar um comunicado ou notícia, o destaque aparecerá aqui para todos os visitantes.</p>
                    </div>
                    {isAdmin && <button type="button" className="newsroom-create-btn" onClick={() => openNewsEditor()}><Plus size={15} /> PUBLICAR PRIMEIRA NOTÍCIA</button>}
                  </div>
                )}

                {selectedPublicNewsPost && (
                  <article className="panel newsroom-full-article">
                    <div className="newsroom-full-article-top">
                      <div className="newsroom-meta"><span>{selectedPublicNewsPost.category}</span><time>{formatNewsDate(selectedPublicNewsPost.published_at)}</time></div>
                      <button type="button" className="newsroom-close-btn" onClick={() => setSelectedNewsPostId(null)} aria-label="Fechar publicação"><X size={17} /></button>
                    </div>
                    <h3>{selectedPublicNewsPost.title}</h3>
                    <p className="newsroom-full-excerpt">{selectedPublicNewsPost.excerpt}</p>
                    {selectedPublicNewsPost.cover_image_url && <img className="newsroom-full-image" src={selectedPublicNewsPost.cover_image_url} alt="" loading="lazy" />}
                    <div className="newsroom-full-body">{selectedPublicNewsPost.body}</div>
                  </article>
                )}

                {isAdmin && newsPosts.length > 0 && (
                  <section className="panel newsroom-manage-panel">
                    <div className="newsroom-manage-heading">
                      <div><div className="section-kicker">ADMINISTRAÇÃO</div><h3>GERENCIAR <span>PUBLICAÇÕES</span></h3></div>
                      <span>{newsPosts.length} PUBLICAÇÃO(ÕES) · {newsroomDraftCount} RASCUNHO(S)</span>
                    </div>
                    <div className="newsroom-manage-list">
                      {newsPosts.slice(0, 12).map(post => (
                        <div className="newsroom-manage-row" key={post.id}>
                          <div className="newsroom-manage-copy">
                            <span className={post.is_published ? 'published' : 'draft'}>{post.is_published ? 'PUBLICADA' : 'RASCUNHO'} · {post.category}</span>
                            <strong>{post.title}</strong>
                            <small>{formatNewsDate(post.published_at)}</small>
                          </div>
                          <div className="newsroom-manage-actions">
                            <button type="button" onClick={() => openNewsEditor(post)} aria-label={'Editar ' + post.title}><Pencil size={14} /> EDITAR</button>
                            <button type="button" className="delete" onClick={() => deleteNewsPost(post.id)} aria-label={'Excluir ' + post.title}><Trash2 size={14} /> EXCLUIR</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </section>

              <section className="newsroom-highlights-grid">
                <article className="panel newsroom-highlight-card">
                  <div className="newsroom-highlight-heading"><div><div className="section-kicker">LAPTIME CONTROL</div><h3>ÚLTIMO <span>RELATÓRIO</span></h3></div><Clock3 size={19} /></div>
                  {latestOfficialSession ? (
                    <>
                      <strong className="newsroom-highlight-value">{latestOfficialRound?.title || 'Etapa oficial'}</strong>
                      <p>{latestOfficialSession.session_name} · {latestOfficialResultCount} resultado(s) reconhecido(s).</p>
                      <button type="button" onClick={() => openRaceCenterRound(latestOfficialSession.round_id)}>CONSULTAR RELATÓRIO <ArrowUpRight size={14} /></button>
                    </>
                  ) : (
                    <div className="newsroom-highlight-empty">Os relatórios e resultados aparecerão aqui após a importação dos documentos oficiais da LapTime.</div>
                  )}
                </article>
                <article className="panel newsroom-highlight-card">
                  <div className="newsroom-highlight-heading"><div><div className="section-kicker">FAN ZONE</div><h3>VOZ DA <span>TORCIDA</span></h3></div><Heart size={19} /></div>
                  {fanLeader && fanLeader.stats.likes + fanLeader.stats.favorites > 0 ? (
                    <>
                      <button type="button" className="newsroom-fan-leader" onClick={() => openDriverProfile(fanLeader.driver.id)}>
                        {fanLeader.driver.photo_url ? <img src={fanLeader.driver.photo_url} alt="" /> : <UserRound size={28} />}
                        <span><strong>{fanLeader.driver.nickname || fanLeader.driver.full_name}</strong><small>{fanLeader.stats.likes + fanLeader.stats.favorites} apoio(s) da torcida</small></span>
                      </button>
                      <button type="button" onClick={() => navigate('fans')}>VER TORCIDA <ArrowUpRight size={14} /></button>
                    </>
                  ) : (
                    <div className="newsroom-highlight-empty">Os pilotos mais apoiados pelos fãs ganham espaço neste destaque.</div>
                  )}
                </article>
                <article className="panel newsroom-highlight-card newsroom-agenda-card">
                  <div className="newsroom-highlight-heading"><div><div className="section-kicker">ROAD TO THE GRID</div><h3>AGENDA <span>DA PISTA</span></h3></div><CalendarDays size={19} /></div>
                  {homeUpcomingRounds.length ? homeUpcomingRounds.map(round => (
                    <button type="button" className="newsroom-agenda-item" key={round.id} onClick={() => openRaceCenterRound(round.id)}>
                      <strong>ETAPA {String(round.round_number).padStart(2, '0')}</strong>
                      <span><b>{round.venue || 'Local a definir'}</b><small>{round.race_date ? new Date(round.race_date + 'T00:00:00').toLocaleDateString('pt-BR') : 'Data a definir'}</small></span>
                      <ArrowUpRight size={13} />
                    </button>
                  )) : <div className="newsroom-highlight-empty">A organização ainda vai definir as próximas datas.</div>}
                  <button type="button" onClick={() => navigate('calendar')}>CALENDÁRIO COMPLETO <ArrowUpRight size={14} /></button>
                </article>
              </section>

              <section className="panel race-analytics-panel">
                <div className="panel-header race-analytics-header">
                  <div>
                    <div className="section-kicker">LAPTIME PERFORMANCE</div>
                    <h3>EVOLUÇÃO <span>DA CORRIDA</span></h3>
                    <p>Compare o desempenho dos pilotos conforme os relatórios oficiais de cada etapa.</p>
                  </div>
                  <div className="race-chart-controls">
                    <select value={raceMetric} onChange={event => setRaceMetric(event.target.value as RaceMetric)} aria-label="Métrica do gráfico">
                      <option value="best_lap">Volta rápida</option>
                      <option value="average_speed">Velocidade média</option>
                      <option value="position">Posição final</option>
                    </select>
                    {isAdmin && (
                      <button type="button" className="race-import-open" onClick={() => setShowRaceImport(current => !current)}>
                        <FileUp size={15} /> {showRaceImport ? 'FECHAR IMPORTAÇÃO' : 'IMPORTAR PDF LAPTIME'}
                      </button>
                    )}
                  </div>
                </div>

                {raceAnalyticsLoading ? (
                  <div className="race-chart-empty"><Activity size={24} /><strong>CARREGANDO DADOS DE CORRIDA...</strong></div>
                ) : raceChartHasValues ? (
                  <div className="race-chart-wrap">
                    <div className="race-chart-summary">
                      <span><b>{raceSessions.length}</b> sessões importadas</span>
                      <span><b>{raceResults.length}</b> resultados reconhecidos</span>
                      <span>Top {raceChartDrivers.length} pilotos por pontuação oficial</span>
                    </div>
                    <svg className="race-performance-chart" viewBox="0 0 920 330" role="img" aria-label="Gráfico de desempenho dos pilotos por etapa">
                      {Array.from({ length: 5 }, (_, index) => {
                        const fraction = index / 4
                        const y = 26 + fraction * 238
                        const range = Math.max(1, raceChartMax - raceChartMin)
                        const value = raceMetric === 'average_speed'
                          ? raceChartMax - range * fraction
                          : raceChartMin + range * fraction
                        return (
                          <g key={'grid-' + index}>
                            <line x1="68" x2="900" y1={y} y2={y} stroke="#35404d" strokeDasharray="4 7" />
                            <text x="56" y={y + 4} textAnchor="end" fill="#8793a2" fontSize="10">
                              {raceMetric === 'best_lap'
                                ? formatLapTime(value)
                                : raceMetric === 'position'
                                  ? 'P' + Math.round(value)
                                  : value.toFixed(1).replace('.', ',')}
                            </text>
                          </g>
                        )
                      })}
                      <line x1="68" y1="26" x2="68" y2="264" stroke="#536071" />
                      <line x1="68" y1="264" x2="900" y2="264" stroke="#536071" />
                      {raceChartSessions.map((session, index) => {
                        const x = raceChartSessions.length === 1
                          ? 484
                          : 68 + (index / (raceChartSessions.length - 1)) * 832
                        const roundNumber = rounds.find(round => round.id === session.round_id)?.round_number || index + 1
                        return (
                          <g key={session.id}>
                            <line x1={x} x2={x} y1="264" y2="269" stroke="#7d8999" />
                            <text x={x} y="286" textAnchor="middle" fill="#c2cbd6" fontSize="10" fontWeight="700">
                              {'E' + String(roundNumber).padStart(2, '0')}
                            </text>
                            <text x={x} y="301" textAnchor="middle" fill="#8290a0" fontSize="8">
                              {session.session_name.length > 14 ? session.session_name.slice(0, 13) + '…' : session.session_name}
                            </text>
                          </g>
                        )
                      })}
                      {raceChartPoints.map((series, seriesIndex) => {
                        const team = teams.find(item => item.id === series.driver.team_id)
                        const color = team?.color || ['#ed2939','#e0b764','#38bdf8','#4ade80','#c084fc','#fb923c'][seriesIndex % 6]
                        const range = Math.max(1, raceChartMax - raceChartMin)
                        const points = series.points.map((point, index) => {
                          if (!point) return null
                          const x = raceChartSessions.length === 1
                            ? 484
                            : 68 + (index / (raceChartSessions.length - 1)) * 832
                          const normalized = (point.value - raceChartMin) / range
                          const yFraction = raceMetric === 'average_speed' ? 1 - normalized : normalized
                          const y = 26 + yFraction * 238
                          return { x, y, point }
                        }).filter((point): point is NonNullable<typeof point> => point !== null)
                        const path = points.map((point, index) => (index === 0 ? 'M' : 'L') + point.x.toFixed(1) + ' ' + point.y.toFixed(1)).join(' ')
                        return (
                          <g key={series.driver.id}>
                            {points.length > 1 && <path d={path} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" opacity=".9" />}
                            {points.map(({ x, y, point }) => (
                              <circle key={point.sessionId} cx={x} cy={y} r="5.5" fill={color} stroke="#10151d" strokeWidth="2">
                                <title>{series.driver.full_name} · {formatRaceMetricValue(point.value, raceMetric)}</title>
                              </circle>
                            ))}
                          </g>
                        )
                      })}
                    </svg>
                    <div className="race-chart-legend">
                      {raceChartPoints.map((series, index) => {
                        const team = teams.find(item => item.id === series.driver.team_id)
                        const color = team?.color || ['#ed2939','#e0b764','#38bdf8','#4ade80','#c084fc','#fb923c'][index % 6]
                        return <span key={series.driver.id}><i style={{ background: color }} />{series.driver.full_name}</span>
                      })}
                    </div>
                    <p className="race-chart-note">
                      {raceMetric === 'best_lap'
                        ? 'Tempo da melhor volta em cada sessão. Quanto menor o tempo, melhor o desempenho.'
                        : raceMetric === 'average_speed'
                          ? 'Velocidade média indicada pelo relatório. Quanto maior, melhor.'
                          : 'Posição final registrada no relatório. Quanto menor o número, melhor.'}
                    </p>
                  </div>
                ) : (
                  <div className="race-chart-empty">
                    <div className="race-chart-empty-icon"><Gauge size={28} /></div>
                    <strong>{raceSessions.length ? 'AGUARDANDO DADOS PARA ESTA MÉTRICA' : 'AINDA NÃO HÁ RELATÓRIOS IMPORTADOS'}</strong>
                    <p>Quando a organização enviar o PDF LapTime de uma etapa, os tempos e resultados aparecerão neste gráfico automaticamente.</p>
                    {isAdmin && <button type="button" className="race-import-open" onClick={() => setShowRaceImport(true)}><FileUp size={15} /> IMPORTAR PRIMEIRO PDF</button>}
                  </div>
                )}

                {isAdmin && showRaceImport && (
                  <div className="race-import-panel">
                    <div className="race-import-heading">
                      <div><div className="section-kicker">ADMINISTRADOR</div><h4>IMPORTAR RELATÓRIO <span>LAPTIME</span></h4></div>
                      <FileText size={20} />
                    </div>
                    <form className="race-import-form" onSubmit={publishRacePdfImport}>
                      <label>ETAPA
                        <select value={raceImportRoundId} onChange={event => setRaceImportRoundId(event.target.value)} required>
                          <option value="">Selecione a etapa...</option>
                          {rounds.map(round => <option key={round.id} value={round.id}>ETAPA {String(round.round_number).padStart(2, '0')} · {round.venue || round.title}</option>)}
                        </select>
                      </label>
                      <label>TIPO DE SESSÃO
                        <select value={raceImportKind} onChange={event => setRaceImportKind(event.target.value as typeof raceImportKind)}>
                          <option value="race">Corrida</option>
                          <option value="qualifying">Classificação / tomada de tempo</option>
                          <option value="practice">Treino</option>
                          <option value="time_trial">Volta cronometrada</option>
                          <option value="other">Outro</option>
                        </select>
                      </label>
                      <label>NOME DA SESSÃO
                        <input value={raceImportName} onChange={event => setRaceImportName(event.target.value)} minLength={2} maxLength={80} required />
                      </label>
                      <label className="race-pdf-file">
                        <span>ARQUIVO PDF · ATÉ 15 MB</span>
                        <input type="file" accept="application/pdf,.pdf" onChange={handleRacePdfSelect} disabled={raceImportParsing || raceImportSaving} />
                      </label>
                      {raceImportParsing && <div className="race-import-status"><Activity size={15} /> LENDO O PDF E IDENTIFICANDO OS RESULTADOS...</div>}
                      {raceImportFile && !raceImportParsing && raceImportRows.length > 0 && (
                        <div className="race-import-recognition">
                          <Check size={15} /> {raceImportRows.length} pilotos reconhecidos em {raceImportPages} página(s) · {raceImportFile.name}
                        </div>
                      )}
                      {raceImportTitle && <div className="race-import-report-title">Relatório: {raceImportTitle}</div>}
                      {raceImportError && <div className="race-import-error"><AlertTriangle size={15} /> {raceImportError}</div>}
                      {raceImportRows.length > 0 && (
                        <div className="race-import-preview">
                          <div className="race-import-preview-head">
                            <strong>CONFERÊNCIA DOS RESULTADOS</strong>
                            <small>Confira o vínculo de cada kart. NC significa não classificado; essas linhas não contam como posição final.</small>
                          </div>
                          <div className="table-wrap race-import-table-wrap">
                            <table>
                              <thead><tr><th>POS.</th><th>KART</th><th>NOME NO PDF</th><th>MELHOR VOLTA</th><th>VOLTAS</th><th>ASSOCIAR AO PILOTO</th></tr></thead>
                              <tbody>
                                {raceImportRows.map((row, index) => (
                                  <tr key={row.position + '-' + row.kartNumber}>
                                    <td>{row.isClassified ? row.position : 'NC'}</td>
                                    <td>{row.kartNumber}</td>
                                    <td>{row.reportedDriverName}</td>
                                    <td className="race-import-time">{formatLapTime(row.bestLapMs)}</td>
                                    <td>{row.lapsCompleted}</td>
                                    <td>
                                      <select value={row.driverId} onChange={event => updateRaceImportDriver(index, event.target.value)}>
                                        <option value="">Selecione o piloto...</option>
                                        {drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.full_name} · Kart #{driver.kart_number}</option>)}
                                      </select>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <div className="race-import-mapping-count">
                            {raceImportRows.filter(row => row.driverId).length} de {raceImportRows.length} pilotos associados
                          </div>
                        </div>
                      )}
                      <div className="race-import-actions">
                        <button type="button" className="circuit-tool-button" onClick={() => {
                          setShowRaceImport(false)
                          setRaceImportFile(null)
                          setRaceImportRows([])
                          setRaceImportHash('')
                          setRaceImportTitle('')
                          setRaceImportPages(0)
                          setRaceImportError('')
                        }} disabled={raceImportSaving}>CANCELAR</button>
                        <button type="submit" className="primary-btn" disabled={raceImportSaving || raceImportParsing || !raceImportFile || raceImportRows.length === 0 || raceImportRows.some(row => !row.driverId) || new Set(raceImportRows.map(row => row.driverId)).size !== raceImportRows.length}>
                          <Check size={15} /> {raceImportSaving ? 'PUBLICANDO RESULTADOS...' : 'CONFIRMAR IMPORTAÇÃO'}
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </section>

              <section className="dashboard-grid">
                <article className="panel standings-panel">
                  <div className="panel-header"><div><div className="section-kicker">DISPUTA PELO TÍTULO</div><h3>CLASSIFICAÇÃO <span>DE PILOTOS</span></h3></div><button className="view-all" onClick={() => navigate('standings')}>VER GERAL <ArrowUpRight size={15} /></button></div>
                  <div className="table-wrap"><table><thead><tr><th>POS.</th><th>PILOTO</th><th>EQUIPE</th><th>VITÓRIAS</th><th className="points-head">PTS.</th></tr></thead><tbody>
                    {sortedDrivers.slice(0, 5).map((driver, index) => <tr key={driver.id}><td><span className={index === 0 ? 'position first' : 'position'}>{String(index + 1).padStart(2, '0')}</span></td><td><button type="button" className="profile-table-link" onClick={() => openDriverProfile(driver.id)}><DriverIdentity driver={driver} team={teams.find(team => team.id === driver.team_id)} /></button></td><td className="muted-cell">{teams.find(team => team.id === driver.team_id)?.name || 'Sem equipe'}</td><td className="muted-cell">{isAdmin ? <input className="score-input" aria-label={'Vitórias de ' + driver.full_name} type="number" min="0" step="1" defaultValue={driver.wins} onBlur={event => updateDriverStat(driver.id, 'wins', event.currentTarget.value)} /> : driver.wins}</td><td className="points-cell">{isAdmin ? <input className="score-input points-input" aria-label={'Pontos de ' + driver.full_name} type="number" min="0" step="1" defaultValue={driver.points} onBlur={event => updateDriverStat(driver.id, 'points', event.currentTarget.value)} /> : driver.points}</td></tr>)}
                    {sortedDrivers.length === 0 && <tr><td colSpan={5} className="empty-cell">Ainda não há pilotos cadastrados.</td></tr>}
                  </tbody></table></div>
                  <div className="panel-note"><Activity size={14} /> Pontuação informada pela organização do campeonato.</div>
                </article>
                <article className="panel next-panel">
                  <div className="panel-header"><div><div className="section-kicker">AGENDA DE CORRIDA</div><h3>PRÓXIMA <span>ETAPA</span></h3></div><div className="round-badge">{nextRound ? String(nextRound.round_number).padStart(2, '0') : '—'} / 12</div></div>
                  <div className="next-race-art"><div className="race-watermark">{nextRound ? String(nextRound.round_number).padStart(2, '0') : '—'}</div><div className="race-flag"><Flag size={28} /></div><div className="race-status">{nextRound?.status === 'postponed' ? 'ADIADA' : 'PRÓXIMA CORRIDA'}</div><h4>{nextRound?.venue || 'LOCAL A DEFINIR'}</h4><p>{nextRound?.race_date ? new Date(nextRound.race_date + 'T00:00:00').toLocaleDateString('pt-BR') : 'Data da corrida será anunciada em breve.'}</p></div>
                  <div className="race-bottom"><span><CalendarDays size={15} /> {nextRound?.race_date ? 'DATA CONFIRMADA' : 'DATA A DEFINIR'}</span><button onClick={() => navigate('calendar')}>CALENDÁRIO <ArrowUpRight size={14} /></button></div>
                </article>
              </section>
              <section className="panel calendar-panel"><div className="panel-header"><div><div className="section-kicker">ROAD TO THE TITLE</div><h3>CALENDÁRIO <span>2027</span></h3></div><button className="view-all" onClick={() => navigate('calendar')}>TODAS AS ETAPAS <ArrowUpRight size={15} /></button></div><div className="rounds-grid">{rounds.slice(0, 6).map(round => <div className={'round-card ' + (round.status === 'upcoming' && round.round_number === nextRound?.round_number ? 'round-next' : '')} key={round.id}><div className="round-top"><span>ETAPA {String(round.round_number).padStart(2, '0')}</span>{round.round_number === nextRound?.round_number ? <span className="round-dot" /> : <span className="round-home-status">{getRoundStatusLabel(round.status)}</span>}</div><strong>{(round.venue || '').trim() || round.title}</strong><div className="round-bottom"><span>{isRoundDatePast(round.race_date) ? 'DATA A REVISAR' : formatRoundDate(round.race_date)}</span><span>{String(round.round_number).padStart(2, '0')} / 12</span></div></div>)}</div></section>
            </>
          )}

          {activePage === 'season-setup' && (
            <>
              <PageHeading
                kicker="SEASON CONTROL · 01 JAN 2027"
                title="ABERTURA DA TEMPORADA"
                description="Centralize as decisões da reunião de abertura: escuderias e duplas, números dos karts, pontuação, regulamento, desempates e calendário oficial."
              />

              <section className="panel season-setup-progress">
                <div className="season-setup-progress-copy">
                  <div className="section-kicker">CHECKLIST DE ABERTURA · TEMPORADA 2027</div>
                  <h2>REUNIÃO DE <span>01.01.2027</span></h2>
                  <p>{setupCompletionCount} de 6 decisões registradas. Os itens só contam como concluídos depois de salvos pela organização.</p>
                </div>
                <div className="season-setup-progress-meter">
                  <strong>{setupCompletionPercent}%</strong>
                  <div className="season-setup-progress-track"><span style={{ width: setupCompletionPercent + '%' }} /></div>
                  <small>ANDAMENTO DA CONFIGURAÇÃO</small>
                </div>
              </section>

              {seasonSetupLoading && <div className="panel season-setup-loading"><Activity size={17} /> CARREGANDO CONFIGURAÇÕES...</div>}

              <form className="season-setup-form" onSubmit={saveSeasonSetup}>
                <div className="season-setup-grid">
                  <section className="panel season-setup-block">
                    <div className="panel-header">
                      <div><div className="section-kicker">GRID & ESCUDERIAS</div><h3>EQUIPES <span>& DUPLAS</span></h3></div>
                      <Users size={18} />
                    </div>
                    <p className="season-setup-description">Esta lista usa os vínculos atuais do cadastro de pilotos e equipes. Faça as alterações na área de gestão e depois marque a conferência.</p>
                    <div className="season-setup-roster">
                      {teams.length > 0 ? teams.map(team => {
                        const members = drivers.filter(driver => driver.team_id === team.id)
                        const teamIcon = getTeamIconSrc(team)
                        return (
                          <div className="season-setup-roster-row" key={team.id}>
                            <span className="season-setup-team-mark" style={{ borderColor: team.color }}>
                              {team.image_url || teamIcon
                                ? <img src={team.image_url || teamIcon} alt="" />
                                : <Flag size={15} />}
                            </span>
                            <span className="season-setup-roster-copy">
                              <strong>{team.name}</strong>
                              <small>{members.length > 0 ? members.map(driver => driver.full_name + ' · #' + driver.kart_number).join(' / ') : 'Nenhum piloto vinculado'}</small>
                            </span>
                            <b>{members.length}/2</b>
                          </div>
                        )
                      }) : <div className="season-setup-empty">Nenhuma escuderia cadastrada.</div>}
                    </div>
                    <div className="season-setup-inline-note">
                      {driversWithoutTeam.length} piloto(s) sem escuderia vinculada.
                    </div>
                    <label className="season-setup-check">
                      <input
                        type="checkbox"
                        checked={seasonSetup.teams_duos_confirmed}
                        onChange={event => setSeasonSetup(current => ({ ...current, teams_duos_confirmed: event.target.checked }))}
                        disabled={!isAdmin}
                      />
                      <span>ESCUDERIAS E DUPLAS CONFERIDAS</span>
                    </label>
                    <button type="button" className="season-setup-link" onClick={() => navigate('people')}>GERENCIAR PILOTOS E EQUIPES <ArrowUpRight size={14} /></button>
                  </section>

                  <section className="panel season-setup-block">
                    <div className="panel-header">
                      <div><div className="section-kicker">IDENTIFICAÇÃO DOS COMPETIDORES</div><h3>NÚMEROS <span>DOS KARTS</span></h3></div>
                      <Flag size={18} />
                    </div>
                    <p className="season-setup-description">Confira os números cadastrados para cada piloto. A numeração é lida diretamente do cadastro oficial.</p>
                    <div className="season-setup-kart-list">
                      {drivers.length > 0 ? [...drivers].sort((a, b) => a.full_name.localeCompare(b.full_name)).map(driver => (
                        <div className="season-setup-kart-row" key={driver.id}>
                          <span>{driver.full_name}</span>
                          <strong>#{driver.kart_number || '—'}</strong>
                        </div>
                      )) : <div className="season-setup-empty">Nenhum piloto cadastrado.</div>}
                    </div>
                    {duplicateKartNumbers.length > 0 && (
                      <div className="season-setup-warning">Atenção: números repetidos no cadastro: {duplicateKartNumbers.map(number => '#' + number).join(', ')}.</div>
                    )}
                    <label className="season-setup-check">
                      <input
                        type="checkbox"
                        checked={seasonSetup.kart_numbers_confirmed}
                        onChange={event => setSeasonSetup(current => ({ ...current, kart_numbers_confirmed: event.target.checked }))}
                        disabled={!isAdmin}
                      />
                      <span>NUMERAÇÃO DOS KARTS CONFERIDA</span>
                    </label>
                    <button type="button" className="season-setup-link" onClick={() => navigate('people')}>EDITAR CADASTROS DE PILOTOS <ArrowUpRight size={14} /></button>
                  </section>
                </div>

                <section className="panel season-setup-block season-setup-rules">
                  <div className="panel-header">
                    <div><div className="section-kicker">DECISÕES DA ORGANIZAÇÃO</div><h3>PONTUAÇÃO <span>& REGULAMENTO</span></h3></div>
                    <ClipboardCheck size={18} />
                  </div>
                  <div className="season-setup-fields">
                    <label className="season-setup-field">
                      SISTEMA DE PONTUAÇÃO
                      <textarea
                        value={seasonSetup.scoring_system}
                        onChange={event => setSeasonSetup(current => ({ ...current, scoring_system: event.target.value }))}
                        maxLength={3000}
                        rows={4}
                        placeholder="Registre aqui os pontos atribuídos por posição, bônus e demais regras de pontuação aprovadas na reunião."
                        disabled={!isAdmin}
                      />
                    </label>
                    <label className="season-setup-field">
                      REGULAMENTO DA TEMPORADA
                      <textarea
                        value={seasonSetup.regulations}
                        onChange={event => setSeasonSetup(current => ({ ...current, regulations: event.target.value }))}
                        maxLength={12000}
                        rows={7}
                        placeholder="Registre as regras oficiais: formato das etapas, procedimentos de corrida, penalidades e demais decisões."
                        disabled={!isAdmin}
                      />
                    </label>
                    <label className="season-setup-field">
                      CRITÉRIOS DE DESEMPATE
                      <textarea
                        value={seasonSetup.tiebreakers}
                        onChange={event => setSeasonSetup(current => ({ ...current, tiebreakers: event.target.value }))}
                        maxLength={3000}
                        rows={4}
                        placeholder="Defina a ordem dos critérios para desempates na classificação."
                        disabled={!isAdmin}
                      />
                    </label>
                    <label className="season-setup-field">
                      OBSERVAÇÕES DA REUNIÃO
                      <textarea
                        value={seasonSetup.meeting_notes}
                        onChange={event => setSeasonSetup(current => ({ ...current, meeting_notes: event.target.value }))}
                        maxLength={6000}
                        rows={4}
                        placeholder="Anote decisões complementares, responsáveis e pendências."
                        disabled={!isAdmin}
                      />
                    </label>
                  </div>
                </section>

                <section className="panel season-setup-calendar">
                  <div className="season-setup-calendar-copy">
                    <div className="section-kicker">AGENDA OFICIAL</div>
                    <h3>CALENDÁRIO <span>2027</span></h3>
                    <p>{roundsWithDateCount} de {rounds.length} etapas com data preenchida. A agenda abaixo reflete o calendário cadastrado no sistema.</p>
                  </div>
                  <div className="season-setup-calendar-actions">
                    <label className="season-setup-check">
                      <input
                        type="checkbox"
                        checked={seasonSetup.calendar_confirmed}
                        onChange={event => setSeasonSetup(current => ({ ...current, calendar_confirmed: event.target.checked }))}
                        disabled={!isAdmin}
                      />
                      <span>CALENDÁRIO REVISADO E CONFIRMADO</span>
                    </label>
                    <button type="button" className="season-setup-link" onClick={() => navigate('calendar')}>ABRIR CALENDÁRIO <ArrowUpRight size={14} /></button>
                  </div>
                </section>

                <div className="season-setup-save-row">
                  <div>
                    {isAdmin
                      ? <><ShieldCheck size={15} /> As alterações ficam públicas após salvar.</>
                      : <><Shield size={15} /> Consulta pública. Apenas a administração pode editar esta central.</>}
                  </div>
                  {isAdmin && (
                    <button type="submit" className="primary-btn" disabled={seasonSetupSaving || seasonSetupLoading}>
                      <Check size={15} /> {seasonSetupSaving ? 'SALVANDO...' : 'SALVAR CONFIGURAÇÃO'}
                    </button>
                  )}
                </div>
                {seasonSetup.updated_at && <p className="season-setup-updated">ÚLTIMA ATUALIZAÇÃO: {new Date(seasonSetup.updated_at).toLocaleString('pt-BR')}</p>}
              </form>
            </>
          )}

          {activePage === 'race-center' && (
            <>
              <PageHeading
                kicker="RACE CONTROL"
                title="CENTRAL DE CORRIDAS"
                description="Acompanhe cada etapa da temporada, consulte os relatórios oficiais e explore os dados de desempenho dos pilotos."
              />

              {!selectedRaceCenterRound ? (
                <>
                  <section className="race-center-intro panel">
                    <div className="race-center-intro-copy">
                      <div className="section-kicker">TEMPORADA 2027</div>
                      <h2>12 ETAPAS. <span>UMA SÓ DISPUTA.</span></h2>
                      <p>Escolha uma etapa para consultar sua programação, o circuito e os resultados publicados pela organização.</p>
                    </div>
                    <div className="race-center-intro-stats">
                      <div><strong>{rounds.length}</strong><span>ETAPAS</span></div>
                      <div><strong>{raceSessions.length}</strong><span>SESSÕES</span></div>
                      <div><strong>{raceResults.length}</strong><span>RESULTADOS</span></div>
                    </div>
                  </section>

                  {raceAnalyticsLoading && <div className="panel race-center-loading"><Activity size={18} /> ATUALIZANDO DADOS DAS CORRIDAS...</div>}

                  <section className="race-center-stage-grid">
                    {rounds.map(round => {
                      const roundSessions = raceSessions.filter(session => session.round_id === round.id)
                      const roundResults = raceResults.filter(result => roundSessions.some(session => session.id === result.session_id))
                      const statusLabel = round.status === 'completed' ? 'CONCLUÍDA' : round.status === 'postponed' ? 'ADIADA' : 'PROGRAMADA'
                      const statusClass = round.status === 'completed' ? 'done' : round.status === 'postponed' ? 'delayed' : 'upcoming'
                      return (
                        <article className="panel race-center-stage-card" key={round.id}>
                          <div className="race-center-stage-top">
                            <span className="race-center-round-number">ETAPA {String(round.round_number).padStart(2, '0')}</span>
                            <span className={'race-center-status ' + statusClass}>{statusLabel}</span>
                          </div>
                          <h3>{round.title}</h3>
                          <div className="race-center-stage-meta">
                            <span><MapPin size={13} /> {round.venue || 'Local a definir'}</span>
                            <span><CalendarDays size={13} /> {round.race_date ? new Date(round.race_date + 'T00:00:00').toLocaleDateString('pt-BR') : 'Data a definir'}</span>
                          </div>
                          <div className="race-center-stage-data">
                            <span><FileText size={13} /> {roundSessions.length} sessão(ões)</span>
                            <span><Users size={13} /> {roundResults.length} resultado(s)</span>
                          </div>
                          <button type="button" className="race-center-open-btn" onClick={() => openRaceCenterRound(round.id)}>
                            VER CENTRAL DA ETAPA <ArrowUpRight size={15} />
                          </button>
                        </article>
                      )
                    })}
                    {rounds.length === 0 && (
                      <div className="panel race-center-loading">Nenhuma etapa cadastrada no calendário.</div>
                    )}
                  </section>
                  <div className="race-center-footnote"><Shield size={13} /> Os resultados oficiais são publicados pela organização após a conferência dos relatórios LapTime.</div>
                </>
              ) : (
                <>
                  <div className="race-center-detail-toolbar">
                    <button type="button" className="race-center-back-btn" onClick={() => setSelectedRaceCenterRoundId('')}>← TODAS AS ETAPAS</button>
                    <span>ETAPA {String(selectedRaceCenterRound.round_number).padStart(2, '0')} / 12</span>
                  </div>

                  <section className="panel race-center-detail-hero">
                    <div className="race-center-detail-copy">
                      <div className="section-kicker">FÓRMULA CLT · TEMPORADA 2027</div>
                      <h2>{selectedRaceCenterRound.title}</h2>
                      <div className="race-center-detail-meta">
                        <span><MapPin size={14} /> {selectedRaceCenterRound.venue || 'Local a definir'}</span>
                        <span><CalendarDays size={14} /> {selectedRaceCenterRound.race_date ? new Date(selectedRaceCenterRound.race_date + 'T00:00:00').toLocaleDateString('pt-BR') : 'Data a definir'}</span>
                        <span className={'race-center-status ' + (selectedRaceCenterRound.status === 'completed' ? 'done' : selectedRaceCenterRound.status === 'postponed' ? 'delayed' : 'upcoming')}>{selectedRaceCenterRound.status === 'completed' ? 'CONCLUÍDA' : selectedRaceCenterRound.status === 'postponed' ? 'ADIADA' : 'PROGRAMADA'}</span>
                      </div>
                    </div>
                    <div className="race-center-detail-actions">
                      {selectedRaceCenterRound.circuit_image_url && (
                        <button type="button" className="race-center-map-btn" onClick={() => openRaceCenterCircuit(selectedRaceCenterRound.id)}>
                          <Route size={15} /> ABRIR MAPA INTERATIVO
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          className="race-center-import-btn"
                          onClick={() => {
                            setRaceImportRoundId(selectedRaceCenterRound.id)
                            setShowRaceImport(true)
                            navigate('overview')
                          }}
                        >
                          <FileUp size={15} /> IMPORTAR RELATÓRIO
                        </button>
                      )}
                    </div>
                  </section>

                  <section className="race-center-stat-grid">
                    <article className="stat-card">
                      <div className="stat-top"><span>SESSÕES IMPORTADAS</span><FileText size={16} /></div>
                      <div className="stat-value">{selectedRaceCenterSessions.length}</div>
                      <div className="stat-foot">Treinos, classificação e corrida</div>
                    </article>
                    <article className="stat-card">
                      <div className="stat-top"><span>RESULTADOS</span><Users size={16} /></div>
                      <div className="stat-value">{selectedRaceCenterResults.length}</div>
                      <div className="stat-foot">Registros reconhecidos nos PDFs</div>
                    </article>
                    <article className="stat-card">
                      <div className="stat-top"><span>VOLTAS REGISTRADAS</span><Activity size={16} /></div>
                      <div className="stat-value">{selectedRaceCenterLaps}</div>
                      <div className="stat-foot">Somatório das sessões desta etapa</div>
                    </article>
                    <article className="stat-card">
                      <div className="stat-top"><span>MELHOR VOLTA</span><Gauge size={16} /></div>
                      <div className="stat-value race-center-best-lap">{Number.isFinite(selectedRaceCenterBestLap) ? formatLapTime(selectedRaceCenterBestLap) : '—'}</div>
                      <div className="stat-foot">Melhor tempo publicado nesta etapa</div>
                    </article>
                  </section>

                  {selectedRaceCenterRound.circuit_image_url ? (
                    <section className="panel race-center-track-panel">
                      <div className="race-center-section-heading">
                        <div><div className="section-kicker">TRACK OVERVIEW</div><h3>MAPA DO <span>CIRCUITO</span></h3></div>
                        <button type="button" className="race-center-map-btn" onClick={() => openRaceCenterCircuit(selectedRaceCenterRound.id)}><Route size={14} /> VER MAPA INTERATIVO</button>
                      </div>
                      <div className="race-center-track-preview">
                        <img src={selectedRaceCenterRound.circuit_image_url} alt={'Mapa do circuito da ' + selectedRaceCenterRound.title} loading="lazy" />
                      </div>
                    </section>
                  ) : (
                    <section className="panel race-center-track-missing">
                      <Route size={20} />
                      <div><strong>MAPA DO CIRCUITO AINDA NÃO PUBLICADO</strong><span>A organização poderá adicionar o mapa desta etapa no Calendário.</span></div>
                      <button type="button" className="race-center-map-btn" onClick={() => openRaceCenterCircuit(selectedRaceCenterRound.id)}>ABRIR CIRCUITO</button>
                    </section>
                  )}

                  <section className="race-center-sessions-section">
                    <div className="race-center-section-heading">
                      <div><div className="section-kicker">OFFICIAL LAPTIME DATA</div><h3>SESSÕES & <span>RESULTADOS</span></h3></div>
                      <span className="race-center-session-count">{selectedRaceCenterSessions.length} SESSÃO(ÕES)</span>
                    </div>

                    {raceAnalyticsLoading && selectedRaceCenterSessions.length === 0 ? (
                      <div className="panel race-center-loading"><Activity size={18} /> CARREGANDO RELATÓRIOS...</div>
                    ) : selectedRaceCenterSessions.length > 0 ? (
                      <div className="race-center-session-list">
                        {selectedRaceCenterSessions.map(session => {
                          const sessionResults = raceResults
                            .filter(result => result.session_id === session.id)
                            .sort((a, b) => Number(b.is_classified) - Number(a.is_classified) || a.position - b.position)
                          return (
                            <article className="panel race-center-session-card" key={session.id}>
                              <div className="race-center-session-header">
                                <div>
                                  <span className="race-center-session-kind">{getSessionKindLabel(session.session_kind)}</span>
                                  <h4>{session.session_name}</h4>
                                  <p>{session.report_title || session.report_file_name}</p>
                                </div>
                                <div className="race-center-session-header-meta">
                                  <strong>{sessionResults.length}</strong>
                                  <span>RESULTADOS</span>
                                  <time dateTime={session.imported_at}>{new Date(session.imported_at).toLocaleDateString('pt-BR')}</time>
                                </div>
                              </div>
                              {sessionResults.length > 0 ? (
                                <div className="table-wrap race-center-results-wrap">
                                  <table className="race-center-results-table">
                                    <thead><tr><th>POS.</th><th>KART</th><th>PILOTO</th><th>VOLTAS</th><th>MELHOR VOLTA</th><th>VEL. MÉDIA</th><th>INTERVALO</th></tr></thead>
                                    <tbody>
                                      {sessionResults.map(result => {
                                        const driver = drivers.find(item => item.id === result.driver_id)
                                        const team = teams.find(item => item.id === driver?.team_id)
                                        const averageSpeed = result.average_speed_kmh === null ? '—' : Number(result.average_speed_kmh).toFixed(1).replace('.', ',') + ' km/h'
                                        return (
                                          <tr key={result.id}>
                                            <td><span className={result.is_classified && result.position === 1 ? 'race-center-position first' : 'race-center-position'}>{result.is_classified ? result.position : 'NC'}</span></td>
                                            <td className="number-cell">{result.reported_kart_number}</td>
                                            <td>
                                              <div className="race-center-driver-cell">
                                                <span className="race-center-driver-team-dot" style={{ background: team?.color || '#6b7482' }} />
                                                <span>
                                                  <button type="button" className="profile-inline-link" onClick={() => driver && openDriverProfile(driver.id)}>
                                                    {driver?.full_name || result.reported_driver_name}
                                                  </button>
                                                  {team && <small>{team.name}</small>}
                                                </span>
                                              </div>
                                            </td>
                                            <td>{result.laps_completed}</td>
                                            <td className="race-center-lap-time">{formatLapTime(result.best_lap_ms)}</td>
                                            <td>{averageSpeed}</td>
                                            <td className="muted-cell">{result.is_classified && result.position === 1 ? 'LÍDER' : formatRaceGap(result.gap_to_leader_ms)}</td>
                                          </tr>
                                        )
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              ) : (
                                <div className="race-center-no-results">O relatório foi importado, mas ainda não há resultados associados a esta sessão.</div>
                              )}
                            </article>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="panel race-center-no-sessions">
                        <div className="race-center-no-sessions-icon"><FileText size={28} /></div>
                        <strong>NENHUM RELATÓRIO PUBLICADO PARA ESTA ETAPA</strong>
                        <p>Quando a organização importar o PDF LapTime desta etapa, os resultados, tempos, voltas e velocidades aparecerão automaticamente aqui.</p>
                        {isAdmin && (
                          <button type="button" className="race-center-import-btn" onClick={() => {
                            setRaceImportRoundId(selectedRaceCenterRound.id)
                            setShowRaceImport(true)
                            navigate('overview')
                          }}>
                            <FileUp size={15} /> IMPORTAR PRIMEIRO RELATÓRIO
                          </button>
                        )}
                      </div>
                    )}
                  </section>
                </>
              )}
            </>
          )}

          {activePage === 'people' && peopleTab === 'duels' && (
            <>
              <PageHeading kicker="HEAD TO HEAD" title="DUELO DE PILOTOS" description="Compare o desempenho dos pilotos com base nos relatórios oficiais importados pela organização." />
              <section className="panel duel-selector-panel">
                <div className="panel-header">
                  <div><div className="section-kicker">ESCOLHA SEU CONFRONTO</div><h3>SELECIONE DOIS <span>PILOTOS DO GRID</span></h3></div>
                  <span className="duel-grid-count">{drivers.length} PILOTOS</span>
                </div>
                <div className="duel-selected-slots">
                  <div className="duel-selected-slot"><span>PILOTO 01</span><strong>{duelDriverA?.nickname || duelDriverA?.full_name || 'Selecione na tabela'}</strong></div>
                  <b>VS</b>
                  <div className="duel-selected-slot"><span>PILOTO 02</span><strong>{duelDriverB?.nickname || duelDriverB?.full_name || 'Selecione na tabela'}</strong></div>
                </div>
                <div className="table-wrap duel-roster-wrap">
                  <table className="duel-roster-table">
                    <thead><tr><th>KART</th><th>PILOTO</th><th>ESCUDERIA</th><th>SELECIONAR COMO</th></tr></thead>
                    <tbody>
                      {sortedDrivers.map(driver => {
                        const team = teams.find(item => item.id === driver.team_id)
                        const isA = duelDriverA?.id === driver.id
                        const isB = duelDriverB?.id === driver.id
                        return <tr key={driver.id} className={isA || isB ? 'duel-roster-selected' : ''}>
                          <td className="number-cell">#{driver.kart_number}</td>
                          <td><div className="duel-roster-driver">{driver.photo_url ? <img src={driver.photo_url} alt="" /> : <span className="duel-roster-avatar"><UserRound size={14} /></span>}<strong>{driver.nickname || driver.full_name}</strong></div></td>
                          <td className="muted-cell"><span className="duel-roster-team"><i style={{ background: team?.color || '#777' }} />{team?.name || 'A definir'}</span></td>
                          <td><div className="duel-roster-actions">
                            <button type="button" className={isA ? 'duel-pick-btn selected' : 'duel-pick-btn'} disabled={isB} onClick={() => setDuelDriverAId(driver.id)}>{isA ? 'PILOTO 01 ✓' : 'PILOTO 01'}</button>
                            <button type="button" className={isB ? 'duel-pick-btn selected' : 'duel-pick-btn'} disabled={isA} onClick={() => setDuelDriverBId(driver.id)}>{isB ? 'PILOTO 02 ✓' : 'PILOTO 02'}</button>
                          </div></td>
                        </tr>
                      })}
                      {sortedDrivers.length === 0 && <tr><td colSpan={4} className="empty-cell">Nenhum piloto cadastrado no grid.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <p className="duel-roster-hint"><Shield size={13} /> Escolha um piloto para cada lado. Você pode montar qualquer confronto entre os pilotos cadastrados.</p>
              </section>
              {duelDriverA && duelDriverB && duelStatsA && duelStatsB ? (
                <>
                  <section className="duel-driver-grid">
                    {[{ driver: duelDriverA, stats: duelStatsA, side: 'a' }, { driver: duelDriverB, stats: duelStatsB, side: 'b' }].map(({ driver, side }) => {
                      const team = teams.find(item => item.id === driver.team_id)
                      return <article className={'panel duel-driver-card duel-' + side} key={driver.id}>
                        <div className="duel-driver-photo" style={{ borderColor: team?.color || '#e52d3b' }}>
                          {driver.photo_url ? <img src={driver.photo_url} alt="" /> : <UserRound size={36} />}
                        </div>
                        <div className="duel-driver-copy">
                          <span>{team?.name || 'EQUIPE A DEFINIR'} · KART #{driver.kart_number}</span>
                          <h2>{driver.nickname || driver.full_name}</h2>
                          <small>{driver.full_name}</small>
                        </div>
                        <div className="duel-driver-points"><strong>{driver.points}</strong><span>PONTOS</span></div>
                      </article>
                    })}
                  </section>
                  <section className="panel duel-comparison-panel">
                    <div className="panel-header"><div><div className="section-kicker">COMPARAÇÃO DE DESEMPENHO</div><h3>OS NÚMEROS <span>DO CONFRONTO</span></h3></div><ArrowLeftRight size={19} /></div>
                    {[
                      { label: 'Vitórias em corrida', key: 'wins', format: (v: number | null) => v === null ? '—' : String(v), better: 'high' },
                      { label: 'Pódios', key: 'podiums', format: (v: number | null) => v === null ? '—' : String(v), better: 'high' },
                      { label: 'Poles', key: 'poles', format: (v: number | null) => v === null ? '—' : String(v), better: 'high' },
                      { label: 'Voltas mais rápidas', key: 'fastestLaps', format: (v: number | null) => v === null ? '—' : String(v), better: 'high' },
                      { label: 'Largadas em corrida', key: 'starts', format: (v: number | null) => v === null ? '—' : String(v), better: 'high' },
                      { label: 'Voltas completadas', key: 'totalLaps', format: (v: number | null) => v === null ? '—' : String(v), better: 'high' },
                      { label: 'Melhor volta', key: 'bestLap', format: (v: number | null) => v === null ? '—' : formatLapTime(v), better: 'low' },
                      { label: 'Velocidade média', key: 'averageSpeed', format: (v: number | null) => v === null ? '—' : v.toFixed(1).replace('.', ',') + ' km/h', better: 'high' },
                      { label: 'Posição média', key: 'averageFinish', format: (v: number | null) => v === null ? '—' : v.toFixed(1).replace('.', ','), better: 'low' },
                    ].map(metric => {
                      const valueA = duelStatsA[metric.key as keyof DriverComparisonStats] as number | null
                      const valueB = duelStatsB[metric.key as keyof DriverComparisonStats] as number | null
                      const validA = valueA !== null && Number.isFinite(valueA)
                      const validB = valueB !== null && Number.isFinite(valueB)
                      const aWins = validA && validB && valueA !== valueB && (metric.better === 'low' ? valueA < valueB : valueA > valueB)
                      const bWins = validA && validB && valueA !== valueB && (metric.better === 'low' ? valueB < valueA : valueB > valueA)
                      return <div className="duel-metric-row" key={metric.key}>
                        <strong className={aWins ? 'duel-metric-winner' : ''}>{metric.format(valueA)}</strong>
                        <span>{metric.label}</span>
                        <strong className={bWins ? 'duel-metric-winner' : ''}>{metric.format(valueB)}</strong>
                      </div>
                    })}
                    <div className="duel-data-note"><Shield size={13} /> Comparação calculada a partir dos relatórios LapTime importados. Métricas sem registros aparecem como traço.</div>
                  </section>
                </>
              ) : (
                <section className="panel duel-empty-state"><Users size={26} /><strong>GRID INSUFICIENTE PARA O DUELO</strong><span>Cadastre pelo menos dois pilotos para comparar o desempenho.</span></section>
              )}
            </>
          )}

          {activePage === 'profile' && (
            <>
              <div className="profile-page-toolbar">
                <button type="button" className="profile-back-btn" onClick={closeProfile}>← VOLTAR PARA PILOTOS & EQUIPES</button>
                <span>PERFIL OFICIAL · FÓRMULA CLT 2027</span>
              </div>

              {selectedProfileDriver ? (
                <>
                  <section className="panel profile-driver-hero" style={{ '--profile-accent': teams.find(team => team.id === selectedProfileDriver.team_id)?.color || '#ed2939' } as React.CSSProperties}>
                    <div className="profile-driver-photo">
                      {selectedProfileDriver.photo_url
                        ? <img src={selectedProfileDriver.photo_url} alt={'Foto de ' + selectedProfileDriver.full_name} />
                        : <div className="profile-photo-empty"><UserRound size={48} /><span>FOTO DO PILOTO</span></div>}
                      <span className="profile-kart-number">#{selectedProfileDriver.kart_number}</span>
                    </div>
                    <div className="profile-driver-copy">
                      <div className="section-kicker">PILOTO · TEMPORADA 2027</div>
                      <h1>{selectedProfileDriver.nickname || selectedProfileDriver.full_name}</h1>
                      {selectedProfileDriver.nickname && <p className="profile-real-name">{selectedProfileDriver.full_name}</p>}
                      <div className="profile-driver-tags">
                        <span>POSIÇÃO {selectedProfilePosition > 0 ? String(selectedProfilePosition).padStart(2, '0') : '—'}</span>
                        <span>KART #{selectedProfileDriver.kart_number}</span>
                        {getNationalityInfo(selectedProfileDriver.nationality_code) && (
                          <span className="profile-nationality-tag">
                            <img src={getNationalityFlagUrl(selectedProfileDriver.nationality_code)} alt="" />
                            {getNationalityInfo(selectedProfileDriver.nationality_code)?.name}
                          </span>
                        )}
                        <button type="button" onClick={() => selectedProfileDriver.team_id && openTeamProfile(selectedProfileDriver.team_id)}>
                          {teams.find(team => team.id === selectedProfileDriver.team_id)?.name || 'SEM ESCUDERIA'} <ArrowUpRight size={12} />
                        </button>
                      </div>
                      <p className="profile-driver-intro">
                        {selectedProfileDriver.bio || 'Este piloto ainda não adicionou uma biografia. Volte em breve para conhecer sua trajetória na Fórmula CLT.'}
                      </p>
                      {selectedProfileDriver.instagram_handle && (
                        <a className="profile-instagram-link" href={'https://www.instagram.com/' + selectedProfileDriver.instagram_handle + '/'} target="_blank" rel="noreferrer">
                          <Instagram size={14} /> @{selectedProfileDriver.instagram_handle}
                        </a>
                      )}
                    </div>
                    <div className="profile-driver-points">
                      <span>PONTOS OFICIAIS</span>
                      <strong>{selectedProfileDriver.points}</strong>
                      <small>NA TEMPORADA 2027</small>
                    </div>
                  </section>

                  {isAdmin && (
                    <section className="panel profile-admin-nationality-editor">
                      <div className="profile-admin-nationality-copy">
                        <div className="section-kicker">PAINEL DA ORGANIZAÇÃO</div>
                        <strong>NACIONALIDADE DO PILOTO</strong>
                        <small>Como administrador, você pode definir ou corrigir a bandeira deste perfil.</small>
                      </div>
                      <NationalityPicker
                        compact
                        value={selectedProfileDriver.nationality_code || ''}
                        onChange={value => { void updateDriverNationality(selectedProfileDriver, value) }}
                        disabled={nationalitySavingId === selectedProfileDriver.id}
                      />
                      {nationalitySavingId === selectedProfileDriver.id && <span className="profile-admin-nationality-saving">SALVANDO...</span>}
                    </section>
                  )}

                  <section className="profile-stat-grid">
                    <article className="stat-card"><div className="stat-top"><span>POSIÇÃO NO CAMPEONATO</span><Trophy size={16} /></div><div className="stat-value">{selectedProfilePosition > 0 ? String(selectedProfilePosition).padStart(2, '0') : '—'}</div><div className="stat-foot">{selectedProfilePosition > 0 ? 'Classificação oficial' : 'Aguardando definição da pontuação'}</div></article>
                    <article className="stat-card"><div className="stat-top"><span>VITÓRIAS OFICIAIS</span><Flag size={16} /></div><div className="stat-value">{selectedProfileDriver.wins}</div><div className="stat-foot">Dados administrados pela organização</div></article>
                    <article className="stat-card"><div className="stat-top"><span>PÓDIOS LAPTIME</span><Trophy size={16} /></div><div className="stat-value">{selectedProfilePodiums}</div><div className="stat-foot">Top 3 em sessões de corrida importadas</div></article>
                    <article className="stat-card"><div className="stat-top"><span>POLES LAPTIME</span><Gauge size={16} /></div><div className="stat-value">{selectedProfilePoles}</div><div className="stat-foot">1º lugar em classificações importadas</div></article>
                    <article className="stat-card"><div className="stat-top"><span>VOLTAS EM CORRIDA</span><Activity size={16} /></div><div className="stat-value">{selectedProfileTotalLaps}</div><div className="stat-foot">Somatório dos relatórios de corrida</div></article>
                    <article className="stat-card"><div className="stat-top"><span>MELHOR VOLTA</span><Zap size={16} /></div><div className="stat-value profile-best-lap">{Number.isFinite(selectedProfileBestLap) ? formatLapTime(selectedProfileBestLap) : '—'}</div><div className="stat-foot">Melhor tempo nas corridas importadas</div></article>
                  </section>

                  <div className="profile-content-grid">
                    <section className="panel profile-info-panel">
                      <div className="panel-header"><div><div className="section-kicker">IDENTIDADE</div><h3>SOBRE O <span>PILOTO</span></h3></div><UserRound size={19} /></div>
                      <div className="profile-info-row"><span>Nome oficial</span><strong>{selectedProfileDriver.full_name}</strong></div>
                      <div className="profile-info-row"><span>Nome de exibição</span><strong>{selectedProfileDriver.nickname || 'Não informado'}</strong></div>
                      <div className="profile-info-row"><span>Número do kart</span><strong>#{selectedProfileDriver.kart_number}</strong></div>
                      <div className="profile-info-row"><span>Nacionalidade</span><strong className="profile-nationality-value">{getNationalityInfo(selectedProfileDriver.nationality_code) ? <><img src={getNationalityFlagUrl(selectedProfileDriver.nationality_code)} alt="" /> {getNationalityInfo(selectedProfileDriver.nationality_code)?.name}</> : 'Não informada'}</strong></div>
                      <div className="profile-info-row"><span>Escuderia</span><strong>{teams.find(team => team.id === selectedProfileDriver.team_id)?.name || 'Sem escuderia'}</strong></div>
                      <div className="profile-info-row"><span>Velocidade média</span><strong>{selectedProfileAverageSpeed === null ? '—' : selectedProfileAverageSpeed.toFixed(1).replace('.', ',') + ' km/h'}</strong></div>
                    </section>
                    <section className="panel profile-performance-panel">
                      <div className="panel-header"><div><div className="section-kicker">DESEMPENHO</div><h3>NÚMEROS <span>DA TEMPORADA</span></h3></div><BarChart3 size={19} /></div>
                      <div className="profile-performance-highlight"><strong>{selectedProfileRaceRows.length}</strong><span>resultados de corrida importados</span></div>
                      <div className="profile-performance-highlight"><strong>{selectedProfileFastestLaps}</strong><span>melhores voltas da sessão</span></div>
                      <div className="profile-performance-highlight"><strong>{selectedProfileQualifyingRows.length}</strong><span>resultados de classificação importados</span></div>
                      <p>As estatísticas de desempenho são calculadas a partir dos relatórios LapTime publicados pela organização. Pontos e vitórias oficiais seguem os registros do campeonato.</p>
                    </section>
                  </div>

                  <section className="panel profile-history-panel">
                    <div className="panel-header"><div><div className="section-kicker">HISTÓRICO DE SESSÕES</div><h3>RESULTADOS <span>DO PILOTO</span></h3></div><span className="profile-history-count">{selectedProfileRows.length} REGISTRO(S)</span></div>
                    {raceAnalyticsLoading && selectedProfileRows.length === 0 ? (
                      <div className="profile-empty-state"><Activity size={20} /> CARREGANDO HISTÓRICO...</div>
                    ) : selectedProfileRows.length > 0 ? (
                      <div className="table-wrap profile-history-table-wrap">
                        <table className="profile-history-table">
                          <thead><tr><th>ETAPA</th><th>SESSÃO</th><th>POS.</th><th>VOLTAS</th><th>MELHOR VOLTA</th><th>VEL. MÉDIA</th><th>DETALHES</th></tr></thead>
                          <tbody>
                            {selectedProfileRows.map(({ result, session, round }) => (
                              <tr key={result.id}>
                                <td>{round ? 'E' + String(round.round_number).padStart(2, '0') : '—'}</td>
                                <td><span className="profile-session-kind">{getSessionKindLabel(session.session_kind)}</span><small>{session.session_name}</small></td>
                                <td><span className={result.is_classified && result.position === 1 ? 'race-center-position first' : 'race-center-position'}>{result.is_classified ? result.position : 'NC'}</span></td>
                                <td>{result.laps_completed}</td>
                                <td className="race-center-lap-time">{formatLapTime(result.best_lap_ms)}</td>
                                <td>{result.average_speed_kmh === null ? '—' : Number(result.average_speed_kmh).toFixed(1).replace('.', ',') + ' km/h'}</td>
                                <td>{round ? <button type="button" className="profile-history-open" onClick={() => openRaceCenterRound(round.id)}>VER ETAPA <ArrowUpRight size={12} /></button> : '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="profile-empty-state">
                        <FileText size={24} />
                        <strong>NENHUM RESULTADO PUBLICADO</strong>
                        <span>Quando os relatórios LapTime forem importados, o histórico deste piloto aparecerá aqui.</span>
                      </div>
                    )}
                  </section>

                  {selectedProfileGalleryItems.length > 0 && (
                    <section className="profile-gallery-section">
                      <div className="race-center-section-heading"><div><div className="section-kicker">MOMENTOS REGISTRADOS</div><h3>GALERIA DO <span>PILOTO</span></h3></div><button type="button" className="race-center-map-btn" onClick={() => navigate('gallery')}>ABRIR GALERIA <ArrowUpRight size={13} /></button></div>
                      <div className="profile-gallery-grid">
                        {selectedProfileGalleryItems.slice(0, 6).map(item => {
                          const publicUrl = supabase.storage.from('race-gallery').getPublicUrl(item.storage_path).data.publicUrl
                          return <article className="panel profile-gallery-item" key={item.id}>
                            <div className="profile-gallery-media">
                              {item.media_type === 'video' ? <video src={publicUrl} controls playsInline preload="metadata" /> : <img src={publicUrl} alt={item.caption || 'Foto publicada pelo piloto'} loading="lazy" />}
                            </div>
                            {item.caption && <p>{item.caption}</p>}
                          </article>
                        })}
                      </div>
                    </section>
                  )}
                </>
              ) : selectedProfileTeam ? (
                <>
                  <section className="panel profile-team-hero" style={{ '--profile-accent': selectedProfileTeam.color } as React.CSSProperties}>
                    <div className="profile-team-logo" style={{ background: ['WILLIAMS', 'CADILLAC'].includes(selectedProfileTeam.name.toUpperCase()) ? '#fff' : selectedProfileTeam.color }}>
                      {selectedProfileTeam.image_url
                        ? <img src={selectedProfileTeam.image_url} alt={'Logotipo da ' + selectedProfileTeam.name} />
                        : <Flag size={42} />}
                    </div>
                    <div className="profile-team-copy">
                      <div className="section-kicker">ESCUDERIA · TEMPORADA 2027</div>
                      <h1>{selectedProfileTeam.name}</h1>
                      <p>Ficha oficial da escuderia na Fórmula CLT 2027. Acompanhe seus pilotos, pontuação e desempenho nas etapas.</p>
                      <div className="profile-team-tags">
                        <span>POSIÇÃO {selectedProfilePosition > 0 ? String(selectedProfilePosition).padStart(2, '0') : '—'}</span>
                        <span>{selectedProfileMembers.length} PILOTO(S)</span>
                      </div>
                    </div>
                    <div className="profile-team-points"><span>PONTOS OFICIAIS</span><strong>{selectedProfileOfficialPoints}</strong><small>TOTAL DOS PILOTOS VINCULADOS</small></div>
                  </section>

                  <section className="profile-stat-grid">
                    <article className="stat-card"><div className="stat-top"><span>POSIÇÃO ENTRE EQUIPES</span><Trophy size={16} /></div><div className="stat-value">{selectedProfilePosition > 0 ? String(selectedProfilePosition).padStart(2, '0') : '—'}</div><div className="stat-foot">{selectedProfilePosition > 0 ? 'Ranking por pontos oficiais somados' : 'Aguardando definição da pontuação'}</div></article>
                    <article className="stat-card"><div className="stat-top"><span>PONTOS OFICIAIS</span><Gauge size={16} /></div><div className="stat-value">{selectedProfileOfficialPoints}</div><div className="stat-foot">Soma dos pilotos vinculados</div></article>
                    <article className="stat-card"><div className="stat-top"><span>VITÓRIAS OFICIAIS</span><Flag size={16} /></div><div className="stat-value">{selectedProfileOfficialWins}</div><div className="stat-foot">Soma dos registros da organização</div></article>
                    <article className="stat-card"><div className="stat-top"><span>PÓDIOS LAPTIME</span><Trophy size={16} /></div><div className="stat-value">{selectedProfilePodiums}</div><div className="stat-foot">Top 3 em sessões de corrida importadas</div></article>
                    <article className="stat-card"><div className="stat-top"><span>POLES LAPTIME</span><Activity size={16} /></div><div className="stat-value">{selectedProfilePoles}</div><div className="stat-foot">1º lugar em classificações importadas</div></article>
                    <article className="stat-card"><div className="stat-top"><span>VOLTAS EM CORRIDA</span><Zap size={16} /></div><div className="stat-value">{selectedProfileTotalLaps}</div><div className="stat-foot">Somatório dos pilotos da escuderia</div></article>
                  </section>

                  <section className="panel profile-team-lineup-panel" style={{ '--profile-accent': selectedProfileTeam.color } as React.CSSProperties}>
                    <div className="panel-header"><div><div className="section-kicker">PILOTOS VINCULADOS</div><h3>FORMAÇÃO <span>DA ESCUDERIA</span></h3></div><Users size={19} /></div>
                    {selectedProfileMembers.length > 0 ? (
                      <div className="profile-lineup-grid">
                        {selectedProfileMembers.map(driver => (
                          <button type="button" className="profile-lineup-card" key={driver.id} onClick={() => openDriverProfile(driver.id)}>
                            <span className="profile-lineup-photo" style={{ background: selectedProfileTeam.color }}>
                              {driver.photo_url ? <img src={driver.photo_url} alt="" loading="lazy" /> : <UserRound size={22} />}
                            </span>
                            <span className="profile-lineup-copy"><strong>{driver.nickname || driver.full_name}</strong><small>KART #{driver.kart_number}</small></span>
                            <ArrowUpRight size={14} />
                          </button>
                        ))}
                      </div>
                    ) : <div className="profile-empty-state">Nenhum piloto está vinculado a esta escuderia.</div>}
                  </section>

                  <section className="panel profile-history-panel">
                    <div className="panel-header"><div><div className="section-kicker">HISTÓRICO DE SESSÕES</div><h3>DESEMPENHO <span>DA ESCUDERIA</span></h3></div><span className="profile-history-count">{selectedProfileRows.length} REGISTRO(S)</span></div>
                    {selectedProfileRows.length > 0 ? (
                      <div className="table-wrap profile-history-table-wrap">
                        <table className="profile-history-table">
                          <thead><tr><th>ETAPA</th><th>SESSÃO</th><th>PILOTO</th><th>POS.</th><th>VOLTAS</th><th>MELHOR VOLTA</th></tr></thead>
                          <tbody>
                            {selectedProfileRows.map(({ result, session, round }) => {
                              const driver = drivers.find(item => item.id === result.driver_id)
                              return <tr key={result.id}>
                                <td>{round ? 'E' + String(round.round_number).padStart(2, '0') : '—'}</td>
                                <td><span className="profile-session-kind">{getSessionKindLabel(session.session_kind)}</span><small>{session.session_name}</small></td>
                                <td><button type="button" className="profile-inline-link" onClick={() => driver && openDriverProfile(driver.id)}>{driver?.full_name || result.reported_driver_name}</button></td>
                                <td><span className={result.is_classified && result.position === 1 ? 'race-center-position first' : 'race-center-position'}>{result.is_classified ? result.position : 'NC'}</span></td>
                                <td>{result.laps_completed}</td>
                                <td className="race-center-lap-time">{formatLapTime(result.best_lap_ms)}</td>
                              </tr>
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="profile-empty-state"><FileText size={23} /><strong>NENHUM RESULTADO PUBLICADO</strong><span>Os resultados dos pilotos vinculados aparecerão aqui assim que a organização importar os relatórios.</span></div>
                    )}
                  </section>

                  {selectedProfileGalleryItems.length > 0 && (
                    <section className="profile-gallery-section">
                      <div className="race-center-section-heading"><div><div className="section-kicker">MOMENTOS REGISTRADOS</div><h3>GALERIA DA <span>ESCUDERIA</span></h3></div><button type="button" className="race-center-map-btn" onClick={() => navigate('gallery')}>ABRIR GALERIA <ArrowUpRight size={13} /></button></div>
                      <div className="profile-gallery-grid">
                        {selectedProfileGalleryItems.slice(0, 6).map(item => {
                          const publicUrl = supabase.storage.from('race-gallery').getPublicUrl(item.storage_path).data.publicUrl
                          return <article className="panel profile-gallery-item" key={item.id}>
                            <div className="profile-gallery-media">
                              {item.media_type === 'video' ? <video src={publicUrl} controls playsInline preload="metadata" /> : <img src={publicUrl} alt={item.caption || 'Foto publicada pela escuderia'} loading="lazy" />}
                            </div>
                            {item.caption && <p>{item.caption}</p>}
                          </article>
                        })}
                      </div>
                    </section>
                  )}
                </>
              ) : (
                <section className="panel profile-empty-state">
                  <UserRound size={26} />
                  <strong>PERFIL NÃO ENCONTRADO</strong>
                  <span>O cadastro pode ter sido removido ou está indisponível.</span>
                  <button type="button" className="profile-back-btn" onClick={closeProfile}>VOLTAR PARA PILOTOS & EQUIPES</button>
                </section>
              )}
            </>
          )}

          {activePage === 'standings' && (
            <>
              <PageHeading kicker="DISPUTA PELO TÍTULO" title="CLASSIFICAÇÃO" description="Acompanhe o grid, as equipes e a pontuação dos pilotos na temporada 2027." />

              <section className="clt-pilot-showcase">
                <div className="clt-pilot-showcase-heading">
                  <div>
                    <div className="section-kicker">GRID DA TEMPORADA · 2027</div>
                    <h3>PILOTOS <span>EM DESTAQUE</span></h3>
                    <p>Conheça os nomes que formam o grid da Fórmula CLT.</p>
                  </div>
                  <div className="round-badge">{drivers.length} PILOTOS</div>
                </div>

                {!standingsAreActive && (
                  <div className="clt-grid-provisional-note">
                    <Activity size={14} />
                    GRID PROVISÓRIO · posições, equipes e nacionalidades serão atualizadas conforme as definições oficiais da temporada.
                  </div>
                )}

                <div className="clt-pilot-showcase-grid">
                  {sortedDrivers.map((driver, index) => {
                    const team = teams.find(item => item.id === driver.team_id)
                    const nationality = getNationalityInfo(driver.nationality_code)
                    return (
                      <button
                        type="button"
                        key={driver.id}
                        className="clt-pilot-showcase-card"
                        style={team?.color ? { background: `linear-gradient(112deg, #121b29 0%, ${team.color} 100%)` } : undefined}
                        onClick={() => openDriverProfile(driver.id)}
                        aria-label={'Abrir perfil de ' + driver.full_name}
                      >
                        <span className="clt-pilot-card-topline">
                          <span>{standingsAreActive ? String(index + 1) + 'º' : 'GRID 2027'}</span>
                          <span className="clt-pilot-card-number">#{driver.kart_number}</span>
                        </span>
                        {driver.photo_url ? (
                          <img className="clt-pilot-card-photo" src={driver.photo_url} alt="" loading="lazy" />
                        ) : (
                          <span className="clt-pilot-card-portrait-placeholder" aria-hidden="true">
                            <span>{driver.full_name.split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase()}</span>
                          </span>
                        )}
                        <span className="clt-pilot-card-copy">
                          <span className="clt-pilot-card-team">
                            <span style={{ background: team?.color || '#e05245' }} />
                            {team?.name || 'EQUIPE A DEFINIR'}
                          </span>
                          <strong>{driver.full_name}</strong>
                          <span className={'clt-pilot-card-nationality' + (nationality ? '' : ' is-pending')}>
                            {nationality
                              ? <><img className="clt-pilot-card-flag-image" src={getNationalityFlagUrl(nationality.code)} alt="" />{nationality.name}</>
                              : <><Flag size={13} /> NACIONALIDADE A DEFINIR</>}
                          </span>
                          <span className="clt-pilot-card-points">{driver.points} <small>PTS.</small></span>
                          <span className="clt-pilot-card-wins">{driver.wins} VITÓRIAS</span>
                        </span>
                        <span className="clt-pilot-card-cta">VER PERFIL <ArrowUpRight size={13} /></span>
                      </button>
                    )
                  })}
                  {sortedDrivers.length === 0 && <div className="panel empty-state">Os pilotos cadastrados aparecerão aqui.</div>}
                </div>
              </section>

              <section className="panel full-panel">
                <div className="panel-header"><div><div className="section-kicker">{standingsAreActive ? 'RANKING OFICIAL' : 'TABELA PROVISÓRIA'}</div><h3>PILOTOS <span>2027</span></h3></div><div className="round-badge">{drivers.length} PILOTOS</div></div>
                <div className="table-wrap"><table><thead><tr><th>POS.</th><th>Nº</th><th>PILOTO</th><th>EQUIPE</th><th>VITÓRIAS</th><th className="points-head">PONTOS</th></tr></thead><tbody>{sortedDrivers.map((driver, index) => <tr key={driver.id}><td><span className={standingsAreActive && index === 0 ? 'position first' : 'position'}>{standingsAreActive ? String(index + 1).padStart(2, '0') : '—'}</span></td><td className="number-cell">{driver.kart_number}</td><td><button type="button" className="profile-table-link" onClick={() => openDriverProfile(driver.id)}><DriverIdentity driver={driver} team={teams.find(team => team.id === driver.team_id)} /></button></td><td className="muted-cell">{teams.find(team => team.id === driver.team_id)?.name || 'Equipe a definir'}</td><td className="muted-cell">{driver.wins}</td><td className="points-cell">{driver.points}</td></tr>)}{sortedDrivers.length === 0 && <tr><td colSpan={6} className="empty-cell">A classificação aparecerá aqui quando os pilotos forem cadastrados.</td></tr>}</tbody></table></div>
                <div className="panel-note"><Activity size={14} /> Os critérios oficiais de pontuação serão aplicados após a confirmação do regulamento. As posições aparecem quando houver resultados lançados.</div>
              </section>
            </>
          )}

          {activePage === 'people' && (
            <>
              <PageHeading kicker="GRID DE LARGADA" title="PILOTOS & EQUIPES" description="Gerencie os participantes e as equipes inscritas no campeonato." />
              <div className="tab-row people-main-tabs"><button className={peopleTab === 'drivers' ? 'tab active-tab' : 'tab'} onClick={() => setPeopleTab('drivers')}> <Users size={15} /> PILOTOS ({drivers.length})</button><button className={peopleTab === 'teams' ? 'tab active-tab' : 'tab'} onClick={() => setPeopleTab('teams')}><Flag size={15} /> EQUIPES ({teams.length})</button><button className={peopleTab === 'duels' ? 'tab active-tab' : 'tab'} onClick={() => setPeopleTab('duels')}><ArrowLeftRight size={15} /> CONFRONTO DE PILOTOS</button></div>
              {isAdmin && peopleTab === 'drivers' && <section className="panel form-panel"><div className="panel-header"><div><div className="section-kicker">NOVO CADASTRO</div><h3>ADICIONAR <span>PILOTO</span></h3></div><Plus size={19} /></div><form className="inline-form" onSubmit={addDriver}><label>Nome do piloto<input value={driverName} onChange={event => setDriverName(event.target.value)} placeholder="Nome completo" required /></label><label>Número do kart<input value={kartNumber} onChange={event => setKartNumber(event.target.value)} placeholder="Ex.: 27" required /></label><label>Equipe<select value={driverTeam} onChange={event => setDriverTeam(event.target.value)}><option value="">Sem equipe</option>{teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label><button className="primary-btn" disabled={saving}><Plus size={15} /> CADASTRAR</button></form></section>}
              {isAdmin && peopleTab === 'teams' && <section className="panel form-panel"><div className="panel-header"><div><div className="section-kicker">NOVO CADASTRO</div><h3>ADICIONAR <span>EQUIPE</span></h3></div><Plus size={19} /></div><form className="inline-form team-form" onSubmit={addTeam}><label>Nome da equipe<input value={teamName} onChange={event => setTeamName(event.target.value)} placeholder="Nome da equipe" required /></label><label>Cor de identificação<input className="color-input" type="color" value={teamColor} onChange={event => setTeamColor(event.target.value)} /></label><button className="primary-btn" disabled={saving}><Plus size={15} /> CADASTRAR</button></form></section>}
              {peopleTab === 'drivers' ? (
                <section className="driver-grid">
                  {drivers.map(driver => {
                    const team = teams.find(item => item.id === driver.team_id)
                    return (
                      <article className="panel driver-card" key={driver.id}>
                        <div className="driver-card-photo" style={{ background: team?.color || '#222936' }}>
                          {driver.photo_url
                            ? <img
                            src={driver.photo_url}
                            alt={'Foto de ' + driver.full_name}
                            loading="lazy"
                            style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain', objectPosition: 'center' }}
                          />
                            : <div className="driver-photo-placeholder"><UserRound size={42} /><span>FOTO DO PILOTO</span></div>}
                          <div className="driver-card-number">#{driver.kart_number}</div>
                          <div
                            className="driver-team-emblem"
                            title={team?.name || 'Sem equipe'}
                            style={{ background: team?.color || '#252c38' }}
                          >
                            {getTeamIconSrc(team)
                              ? <img src={getTeamIconSrc(team)} alt="" loading="lazy" />
                              : <Flag size={19} />}
                          </div>
                        </div>
                        <div className="driver-card-info">
                          <div className="driver-team-label"><span style={{ background: team?.color || '#697386' }} />{team?.name || 'SEM EQUIPE'}</div>
                          <h3>{driver.full_name}</h3>
                          {driver.nickname && <div className="driver-card-nickname">“{driver.nickname}”</div>}
                          {isAdmin && (
                            <form
                              className="driver-kart-admin-editor"
                              onSubmit={event => {
                                event.preventDefault()
                                const formData = new FormData(event.currentTarget)
                                void updateDriverKartNumber(driver, String(formData.get('kartNumber') || ''))
                              }}
                            >
                              <label htmlFor={'admin-kart-' + driver.id}>NÚMERO DO KART</label>
                              <div>
                                <span>#</span>
                                <input
                                  id={'admin-kart-' + driver.id}
                                  name="kartNumber"
                                  type="text"
                                  inputMode="numeric"
                                  pattern="[0-9]{1,3}"
                                  maxLength={3}
                                  defaultValue={driver.kart_number}
                                  aria-label={'Número do kart de ' + driver.full_name}
                                  onChange={event => { event.currentTarget.value = event.currentTarget.value.replace(/[^0-9]/g, '').slice(0, 3) }}
                                  required
                                />
                                <button type="submit" disabled={kartNumberSavingId === driver.id}>
                                  {kartNumberSavingId === driver.id ? 'SALVANDO...' : 'SALVAR'}
                                </button>
                              </div>
                            </form>
                          )}
                          {driver.bio && <p className="driver-card-bio">{driver.bio}</p>}
                          {driver.instagram_handle && <a className="driver-card-instagram" href={'https://www.instagram.com/' + driver.instagram_handle + '/'} target="_blank" rel="noreferrer"><Instagram size={12} /> @{driver.instagram_handle}</a>}
                          <div className="driver-card-stats">
                            <span><Trophy size={13} /> {driver.points} PTS</span>
                            <span><Flag size={13} /> {driver.wins} VITÓRIAS</span>
                          </div>
                          <FanActions
                            driverId={driver.id}
                            stats={fanStats[driver.id] || EMPTY_FAN_STATS}
                            busy={fanVotingKey?.startsWith(driver.id + ':') || false}
                            onToggle={toggleFanVote}
                          />
                          <button type="button" className="profile-open-btn" onClick={() => openDriverProfile(driver.id)}>
                            VER PERFIL COMPLETO <ArrowUpRight size={14} />
                          </button>
                          {isAdmin && (
                            <label className="driver-image-upload">
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                onChange={event => uploadDriverPhoto(driver.id, event)}
                                disabled={uploadingDriverId === driver.id}
                              />
                              <ImagePlus size={14} />
                              {uploadingDriverId === driver.id ? 'ENVIANDO FOTO...' : driver.photo_url ? 'TROCAR FOTO DO PILOTO' : 'ADICIONAR FOTO DO PILOTO'}
                            </label>
                          )}
                        </div>
                        {isAdmin && <button className="icon-button danger" onClick={() => removeDriver(driver.id)} title="Remover piloto"><Trash2 size={15} /></button>}
                      </article>
                    )
                  })}
                  {drivers.length === 0 && <div className="panel empty-state">Nenhum piloto cadastrado ainda.</div>}
                </section>
              )
                : <section className="team-grid">
                  {teams.map(team => {
                    const teamDrivers = drivers
                      .filter(driver => driver.team_id === team.id)
                      .sort((a, b) => a.full_name.localeCompare(b.full_name))
                    const selectedDriverId = teamDriverSelections[team.id] || ''

                    return (
                      <article className="panel team-card team-roster-card" key={team.id}>
                        <div
                          className={`team-emblem${['ALPINE', 'WILLIAMS', 'CADILLAC'].includes(team.name.toLocaleUpperCase('en-US')) ? ' team-emblem-logo' : ''}`}
                          style={{ background: ['WILLIAMS', 'CADILLAC'].includes(team.name.toLocaleUpperCase('en-US')) ? '#fff' : team.color }}
                        >
                          {team.image_url
                            ? <img src={team.image_url} alt={'Imagem da escuderia ' + team.name} loading="lazy" />
                            : <div className="team-placeholder"><Flag size={22} /><span>IDENTIDADE DA ESCUDERIA</span></div>}
                        </div>

                        <div className="team-info">
                          <div className="team-title-row">
                            <span className="team-card-mini-icon" style={{ background: team.color }}>
                              {getTeamIconSrc(team)
                                ? <img src={getTeamIconSrc(team)} alt="" loading="lazy" />
                                : <Flag size={15} />}
                            </span>
                            <strong>{team.name}</strong>
                          </div>
                          <span>{teamDrivers.length} piloto(s) inscrito(s)</span>
                          <button type="button" className="profile-open-btn profile-open-btn-team" onClick={() => openTeamProfile(team.id)}>
                            VER PERFIL DA ESCUDERIA <ArrowUpRight size={14} />
                          </button>

                          <div className="team-roster-list">
                            {teamDrivers.length > 0 ? teamDrivers.map(driver => (
                              <div className="team-roster-row" key={driver.id}>
                                <button type="button" className="team-roster-identity team-roster-profile" onClick={() => openDriverProfile(driver.id)}>
                                  <b>{driver.full_name}</b>
                                  <small>Kart #{driver.kart_number} · VER PERFIL</small>
                                </button>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    className="team-roster-remove"
                                    onClick={() => changeDriverTeam(driver.id, null)}
                                    disabled={assigningDriverId === driver.id}
                                    title={'Desvincular ' + driver.full_name + ' desta escuderia'}
                                  >
                                    <UserMinus size={13} />
                                    <span>Desvincular</span>
                                  </button>
                                )}
                              </div>
                            )) : (
                              <div className="team-roster-empty">Nenhum piloto vinculado a esta escuderia.</div>
                            )}
                          </div>

                          {isAdmin && (
                            <div className="team-assign">
                              <label>
                                ADICIONAR PILOTO JÁ CADASTRADO
                                <select
                                  value={selectedDriverId}
                                  onChange={event => setTeamDriverSelections(current => ({
                                    ...current,
                                    [team.id]: event.target.value,
                                  }))}
                                  disabled={drivers.length === 0 || assigningDriverId !== null}
                                >
                                  <option value="">Selecione um piloto...</option>
                                  {[...drivers]
                                    .filter(driver => driver.team_id !== team.id)
                                    .sort((a, b) => a.full_name.localeCompare(b.full_name))
                                    .map(driver => {
                                      const currentTeam = teams.find(item => item.id === driver.team_id)
                                      return (
                                        <option key={driver.id} value={driver.id}>
                                          {driver.full_name} · Kart #{driver.kart_number}
                                          {currentTeam ? ' — atualmente: ' + currentTeam.name : ' — sem escuderia'}
                                        </option>
                                      )
                                    })}
                                </select>
                              </label>
                              <button
                                type="button"
                                className="team-assign-button"
                                onClick={() => selectedDriverId && changeDriverTeam(selectedDriverId, team.id)}
                                disabled={!selectedDriverId || assigningDriverId !== null}
                              >
                                <UserPlus size={14} />
                                {assigningDriverId === selectedDriverId ? 'VINCULANDO...' : 'VINCULAR PILOTO'}
                              </button>
                              <small>O piloto será aproveitado do cadastro existente. Se já estiver em outra escuderia, você poderá confirmar a transferência.</small>
                            </div>
                          )}

                          {isAdmin && (
                            <label className="team-image-upload">
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                onChange={event => uploadTeamImage(team.id, event)}
                                disabled={uploadingTeamId === team.id}
                              />
                              <ImagePlus size={14} />
                              {uploadingTeamId === team.id ? 'ENVIANDO IMAGEM...' : team.image_url ? 'TROCAR IMAGEM DA ESCUDERIA' : 'ADICIONAR IMAGEM DA ESCUDERIA'}
                            </label>
                          )}

                          {isAdmin && (
                            <div className="team-icon-admin">
                              <label className="team-icon-upload">
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                  onChange={event => uploadTeamIcon(team.id, event)}
                                  disabled={uploadingTeamIconId === team.id}
                                />
                                <span className="team-icon-upload-preview" style={{ background: team.color }}>
                                  {getTeamIconSrc(team)
                                    ? <img src={getTeamIconSrc(team)} alt="" loading="lazy" />
                                    : <Flag size={15} />}
                                </span>
                                <span className="team-icon-upload-copy">
                                  <b>{uploadingTeamIconId === team.id ? 'ENVIANDO MINI-ÍCONE...' : team.icon_url ? 'TROCAR MINI-ÍCONE' : 'ADICIONAR MINI-ÍCONE'}</b>
                                  <small>Emblema separado para listas e cartões · até 1 MB</small>
                                </span>
                                <ImagePlus size={15} />
                              </label>
                              {team.icon_url && (
                                <button
                                  type="button"
                                  className="team-icon-reset"
                                  onClick={() => resetTeamIcon(team.id)}
                                  disabled={uploadingTeamIconId === team.id}
                                >
                                  RESTAURAR EMBLEMA PADRÃO
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {isAdmin && (
                          <button className="icon-button danger team-remove-button" onClick={() => removeTeam(team.id)} title="Remover equipe">
                            <Trash2 size={15} />
                          </button>
                        )}
                      </article>
                    )
                  })}
                  {teams.length === 0 && <div className="panel empty-state">Nenhuma equipe cadastrada ainda.</div>}
                </section>}
            </>
          )}


          {activePage === 'fans' && (
            <>
              <PageHeading kicker="VOZ DAS ARQUIBANCADAS" title="TORCIDA CLT" description="Apoie seus pilotos favoritos, deixe sua curtida e acompanhe quem está conquistando a torcida na temporada 2027." />
              <section className="fan-summary-grid">
                <article className="stat-card">
                  <div className="stat-top"><span>CURTIDAS DA TORCIDA</span><ThumbsUp size={17} /></div>
                  <div className="stat-value">{totalFanLikes}</div>
                  <div className="stat-foot">Apoios registrados em todos os pilotos</div>
                </article>
                <article className="stat-card">
                  <div className="stat-top"><span>PILOTOS FAVORITADOS</span><Star size={17} /></div>
                  <div className="stat-value">{totalFanFavorites}</div>
                  <div className="stat-foot">Favoritos marcados pela comunidade</div>
                </article>
                <article className="stat-card fan-leader-stat">
                  <div className="stat-top"><span>DESTAQUE DA TORCIDA</span><Heart size={17} /></div>
                  <div className="stat-value stat-name">{fanLeader && (fanLeader.stats.likes + fanLeader.stats.favorites) > 0 ? fanLeader.driver.full_name : 'A definir'}</div>
                  <div className="stat-foot">{fanLeader && (fanLeader.stats.likes + fanLeader.stats.favorites) > 0 ? (fanLeader.stats.likes + fanLeader.stats.favorites) + ' manifestações de apoio' : 'Aguardando os primeiros votos'}</div>
                </article>
              </section>

              <section className="panel fan-chart-panel">
                <div className="panel-header">
                  <div><div className="section-kicker">TERMÔMETRO POPULAR</div><h3>POPULARIDADE <span>DOS PILOTOS</span></h3></div>
                  <div className="fan-chart-icon"><BarChart3 size={20} /></div>
                </div>
                <div className="fan-chart-legend">
                  <span><i className="fan-legend-like" /> CURTIDAS</span>
                  <span><i className="fan-legend-favorite" /> FAVORITOS</span>
                </div>
                {fanLeaderboard.length > 0 ? (
                  <div className="fan-chart">
                    {fanLeaderboard.map(({ driver, stats }, index) => {
                      const maxValue = Math.max(1, ...fanLeaderboard.map(item => Math.max(item.stats.likes, item.stats.favorites)))
                      const total = stats.likes + stats.favorites
                      return (
                        <div className="fan-chart-row" key={driver.id}>
                          <div className="fan-chart-driver">
                            <b>{String(index + 1).padStart(2, '0')}</b>
                            <span className="fan-chart-avatar">
                              {driver.photo_url ? <img
                                  src={driver.photo_url}
                                  alt=""
                                  loading="lazy"
                                  style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain', objectPosition: 'center' }}
                                /> : <UserRound size={15} />}
                            </span>
                            <span className="fan-chart-name">{driver.full_name}<small>#{driver.kart_number}</small></span>
                          </div>
                          <div className="fan-chart-bars">
                            <div className="fan-bar-line">
                              <span>CURTIDAS</span>
                              <div className="fan-bar-track"><div className="fan-bar-fill fan-bar-like" style={{ width: (stats.likes / maxValue * 100) + '%' }} /></div>
                              <b>{stats.likes}</b>
                            </div>
                            <div className="fan-bar-line">
                              <span>FAVORITOS</span>
                              <div className="fan-bar-track"><div className="fan-bar-fill fan-bar-favorite" style={{ width: (stats.favorites / maxValue * 100) + '%' }} /></div>
                              <b>{stats.favorites}</b>
                            </div>
                          </div>
                          <div className="fan-chart-total"><strong>{total}</strong><small>APOIOS</small></div>
                        </div>
                      )
                    })}
                  </div>
                ) : <div className="empty-state">Ainda não há pilotos cadastrados para receber votos.</div>}
                <div className="panel-note"><Heart size={14} /> O ranking popular é independente da classificação oficial por pontos.</div>
              </section>

              <section className="section-heading fan-drivers-heading">
                <div><div className="section-kicker">ESCOLHA SEU FAVORITO</div><h2>APOIE SEU PILOTO</h2></div>
                <div className="updated"><span /> {fanVotingKey ? 'REGISTRANDO PARTICIPAÇÃO' : 'VOTAÇÃO DA TORCIDA'}</div>
              </section>
              <section className="fan-driver-grid">
                {fanLeaderboard.map(({ driver, stats }) => {
                  const team = teams.find(item => item.id === driver.team_id)
                  return (
                    <article className="panel fan-driver-card" key={driver.id}>
                      <div className="fan-driver-visual" style={{ background: team?.color || '#222936' }}>
                        {driver.photo_url
                          ? <img src={driver.photo_url} alt={'Foto de ' + driver.full_name} loading="lazy" />
                          : <div className="driver-photo-placeholder"><UserRound size={38} /><span>FOTO DO PILOTO</span></div>}
                        <span className="fan-kart-number">#{driver.kart_number}</span>
                        <span className="fan-team-emblem" title={team?.name || 'Sem equipe'} style={{ background: team?.color || '#252c38' }}>
                          {getTeamIconSrc(team) ? <img src={getTeamIconSrc(team)} alt="" loading="lazy" /> : <Flag size={16} />}
                        </span>
                      </div>
                      <div className="fan-driver-info">
                        <div className="driver-team-label"><span style={{ background: team?.color || '#697386' }} />{team?.name || 'SEM EQUIPE'}</div>
                        <h3>{driver.full_name}</h3>
                        <div className="fan-driver-stats">
                          <span><Trophy size={13} /> {driver.points} PTS OFICIAIS</span>
                          <span><Heart size={13} /> {stats.likes + stats.favorites} APOIOS DA TORCIDA</span>
                        </div>
                        <FanActions
                          driverId={driver.id}
                          stats={stats}
                          busy={fanVotingKey?.startsWith(driver.id + ':') || false}
                          onToggle={toggleFanVote}
                        />
                      </div>
                    </article>
                  )
                })}
                {fanLeaderboard.length === 0 && <div className="panel empty-state">Assim que os pilotos forem cadastrados, a torcida poderá participar por aqui.</div>}
              </section>

              <section className="fan-comments-section">
                <div className="section-heading fan-comments-heading">
                  <div><div className="section-kicker">OPINIÃO DAS ARQUIBANCADAS</div><h2>COMENTÁRIOS DA TORCIDA</h2></div>
                  <div className="updated"><MessageSquare size={13} /> {fanComments.length} PUBLICAÇÕES</div>
                </div>
                <div className="fan-comments-layout">
                  <article className="panel fan-comment-form-panel">
                    <div className="panel-header">
                      <div><div className="section-kicker">DEIXE SUA MARCA</div><h3>FALE SOBRE <span>UM PILOTO</span></h3></div>
                      <Send size={18} />
                    </div>
                    <form className="fan-comment-form" onSubmit={submitFanComment}>
                      <label>
                        SEU NOME E SOBRENOME
                        <input
                          type="text"
                          autoComplete="name"
                          value={commentDisplayName}
                          onChange={event => { setCommentDisplayName(event.target.value); setCommentError('') }}
                          placeholder="Ex.: Pedro Henrique"
                          maxLength={60}
                          required
                        />
                      </label>
                      <small className="fan-field-hint">Precisamos de nome e sobrenome. Não aceitamos números, apelidos genéricos ou palavras aleatórias.</small>
                      <label>
                        PILOTO
                        <select
                          value={commentDriverId || drivers[0]?.id || ''}
                          onChange={event => setCommentDriverId(event.target.value)}
                          required
                        >
                          {drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.full_name} · #{driver.kart_number}</option>)}
                        </select>
                      </label>
                      <label>
                        SEU COMENTÁRIO
                        <textarea
                          value={commentBody}
                          onChange={event => { setCommentBody(event.target.value); setCommentError('') }}
                          placeholder="O que você está achando da temporada ou desse piloto?"
                          rows={5}
                          maxLength={400}
                          required
                        />
                      </label>
                      <div className="fan-comment-form-bottom">
                        <span>{commentBody.length}/400 caracteres</span>
                        <button className="primary-btn" type="submit" disabled={commentSubmitting || !drivers.length}>
                          <Send size={14} /> {commentSubmitting ? 'PUBLICANDO...' : 'PUBLICAR COMENTÁRIO'}
                        </button>
                      </div>
                      {commentError && <div className="fan-comment-error" role="alert">{commentError}</div>}
                    </form>
                    <div className="fan-comment-rule"><Shield size={13} /> Um comentário a cada 30 segundos por navegador. A administração pode remover publicações inadequadas.</div>
                  </article>

                  <article className="panel fan-comment-feed-panel">
                    <div className="fan-comment-feed-head">
                      <div><div className="section-kicker">MURAL DA COMUNIDADE</div><h3>ÚLTIMAS <span>OPINIÕES</span></h3></div>
                      <select
                        aria-label="Filtrar comentários por piloto"
                        value={commentFilterDriverId}
                        onChange={event => setCommentFilterDriverId(event.target.value)}
                      >
                        <option value="all">Todos os pilotos</option>
                        {drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.full_name}</option>)}
                      </select>
                    </div>
                    <div className="fan-comment-feed">
                      {visibleFanComments.map(comment => {
                        const commentedDriver = drivers.find(driver => driver.id === comment.driver_id)
                        return (
                          <article className="fan-comment-item" key={comment.id}>
                            <div className="fan-comment-topline">
                              <div className="fan-comment-author">
                                <strong>{comment.display_name}</strong>
                                <span>comentou sobre <b>{commentedDriver?.full_name || 'piloto'}</b></span>
                              </div>
                              <div className="fan-comment-actions">
                                <time dateTime={comment.created_at}>{formatFanCommentDate(comment.created_at)}</time>
                                {isAdmin && <button className="fan-comment-delete" onClick={() => deleteFanComment(comment.id)} title="Excluir comentário" aria-label="Excluir comentário"><Trash2 size={14} /></button>}
                              </div>
                            </div>
                            <p>{comment.body}</p>
                          </article>
                        )
                      })}
                      {visibleFanComments.length === 0 && (
                        <div className="fan-comment-empty">
                          <MessageSquare size={24} />
                          <strong>Nenhum comentário por aqui ainda.</strong>
                          <span>Seja o primeiro a compartilhar sua opinião com a torcida!</span>
                        </div>
                      )}
                    </div>
                    <div className="panel-note"><MessageSquare size={14} /> Os comentários são públicos e aparecem para todos os visitantes.</div>
                  </article>
                </div>
              </section>

              <p className="fan-privacy-note">A participação não exige cadastro. Curtidas, favoritos e comentários ficam associados a um identificador aleatório salvo neste navegador. O nome exibido é informado pelo visitante e não tem verificação de identidade civil. Trocar de navegador ou limpar os dados do site cria uma nova identificação.</p>
            </>
          )}

          {activePage === 'gallery' && (
            <>
              <PageHeading
                kicker="REGISTROS DA TEMPORADA"
                title="GALERIA DA CORRIDA"
                description="Fotos e vídeos registrados pelos pilotos. Os melhores momentos da Fórmula CLT, reunidos em um só lugar."
              />

              <section className="gallery-toolbar">
                <div className="gallery-count">
                  <div className="section-kicker">ÁLBUM DA TEMPORADA</div>
                  <strong>{galleryItems.length} MÍDIA(S) PUBLICADA(S)</strong>
                </div>
                <div className="gallery-filters" aria-label="Filtrar galeria">
                  <button type="button" className={galleryFilter === 'all' ? 'active' : ''} onClick={() => setGalleryFilter('all')}>TODOS</button>
                  <button type="button" className={galleryFilter === 'image' ? 'active' : ''} onClick={() => setGalleryFilter('image')}><Images size={14} /> FOTOS</button>
                  <button type="button" className={galleryFilter === 'video' ? 'active' : ''} onClick={() => setGalleryFilter('video')}><Video size={14} /> VÍDEOS</button>
                </div>
              </section>

              {circuitPilotVerified && activePilotProfile ? (
                <section className="panel gallery-upload-panel">
                  <div className="gallery-upload-heading">
                    <div>
                      <div className="section-kicker">CONTRIBUIÇÃO DOS PILOTOS</div>
                      <h3>COMPARTILHE UM <span>MOMENTO DA CORRIDA</span></h3>
                      <p>Publicado como {activePilotProfile.full_name} · Kart #{activePilotProfile.kart_number}</p>
                    </div>
                    <UploadCloud size={23} />
                  </div>
                  <form className="gallery-upload-form" onSubmit={publishGalleryMedia}>
                    <label className="gallery-file-picker">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                        onChange={event => {
                          const selectedFile = event.target.files?.[0] || null
                          event.target.value = ''
                          setGalleryFile(selectedFile)
                        }}
                        disabled={galleryUploading}
                      />
                      <Images size={20} />
                      <span>{galleryFile ? galleryFile.name : 'ESCOLHER FOTO OU VÍDEO'}</span>
                      <small>{galleryFile ? (galleryFile.size / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB' : 'JPG, PNG, WEBP, GIF, MP4 ou WEBM'}</small>
                    </label>
                    <label className="gallery-caption-field">
                      LEGENDA (OPCIONAL)
                      <input
                        type="text"
                        value={galleryCaption}
                        onChange={event => setGalleryCaption(event.target.value)}
                        placeholder="Ex.: Ultrapassagem na última volta..."
                        maxLength={180}
                        disabled={galleryUploading}
                      />
                    </label>
                    <div className="gallery-upload-footer">
                      <span>Fotos até 10 MB · Vídeos até 50 MB</span>
                      <button className="primary-btn" type="submit" disabled={galleryUploading || !galleryFile}>
                        <UploadCloud size={15} /> {galleryUploading ? 'ENVIANDO...' : 'PUBLICAR NA GALERIA'}
                      </button>
                    </div>
                  </form>
                </section>
              ) : (
                <section className="panel gallery-pilot-notice">
                  <div className="gallery-pilot-notice-icon"><UserRound size={20} /></div>
                  <div>
                    <strong>VOCÊ É PILOTO DA FÓRMULA CLT?</strong>
                    <p>Entre na Área do Piloto com seu código individual para publicar fotos e vídeos. A galeria continua aberta para todos visualizarem.</p>
                  </div>
                  <button type="button" className="secondary-btn" onClick={() => navigate('pilot')}>ENTRAR NA ÁREA DO PILOTO <ArrowUpRight size={14} /></button>
                </section>
              )}

              <section className="gallery-grid">
                {galleryLoading && <div className="panel gallery-empty"><Activity size={22} /><strong>CARREGANDO GALERIA...</strong></div>}
                {!galleryLoading && filteredGalleryItems.map(item => {
                  const driver = drivers.find(person => person.id === item.driver_id)
                  const team = teams.find(person => person.id === driver?.team_id)
                  const publicUrl = supabase.storage.from('race-gallery').getPublicUrl(item.storage_path).data.publicUrl
                  return (
                    <article className="panel gallery-card" key={item.id}>
                      <div className="gallery-card-media">
                        {item.media_type === 'video'
                          ? <video src={publicUrl} controls playsInline preload="metadata" />
                          : <img src={publicUrl} alt={item.caption || ('Foto publicada por ' + (driver?.full_name || 'piloto'))} loading="lazy" />}
                        <span className="gallery-media-type">{item.media_type === 'video' ? <><Video size={12} /> VÍDEO</> : <><Images size={12} /> FOTO</>}</span>
                      </div>
                      <div className="gallery-card-info">
                        <div className="gallery-publisher">
                          <span className="gallery-publisher-avatar" style={{ background: team?.color || '#252c38' }}>
                            {driver?.photo_url ? <img src={driver.photo_url} alt="" loading="lazy" /> : <UserRound size={16} />}
                          </span>
                          <span className="gallery-publisher-name">
                            <strong>{driver?.nickname || driver?.full_name || 'Piloto'}</strong>
                            <small>KART #{driver?.kart_number || '—'} · {team?.name || 'SEM ESCUDERIA'}</small>
                          </span>
                          <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}</time>
                        </div>
                        {item.caption && <p className="gallery-card-caption">{item.caption}</p>}
                        <div className="gallery-card-file-meta">
                          {item.media_type === 'video' ? 'VÍDEO' : 'FOTO'} · {(item.file_size_bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB
                        </div>
                      </div>
                    </article>
                  )
                })}
                {!galleryLoading && galleryItems.length === 0 && (
                  <div className="panel gallery-empty">
                    <Images size={28} />
                    <strong>A GALERIA AINDA ESTÁ VAZIA</strong>
                    <span>Quando os pilotos publicarem fotos e vídeos, os registros aparecerão aqui para todos.</span>
                  </div>
                )}
                {!galleryLoading && galleryItems.length > 0 && filteredGalleryItems.length === 0 && (
                  <div className="panel gallery-empty">
                    <Images size={26} />
                    <strong>NENHUMA MÍDIA NESTE FILTRO</strong>
                    <span>Escolha outra categoria para ver os registros publicados.</span>
                  </div>
                )}
              </section>
            </>
          )}

          {activePage === 'pilot' && (
            <>
              <PageHeading
                kicker="PILOT PADDOCK"
                title="ÁREA DO PILOTO"
                description="Acesse seu perfil individual, atualize sua apresentação e acompanhe seus números na Fórmula CLT."
              />

              {circuitPilotVerified && activePilotProfile ? (
                <>
                  <section className="pilot-profile-hero panel">
                    <div className="pilot-profile-avatar" style={{ background: teams.find(team => team.id === activePilotProfile.team_id)?.color || '#252c38' }}>
                      {activePilotProfile.photo_url
                        ? <img src={activePilotProfile.photo_url} alt={'Foto de ' + activePilotProfile.full_name} />
                        : <UserRound size={42} />}
                    </div>
                    <div className="pilot-profile-hero-copy">
                      <div className="section-kicker">PERFIL VERIFICADO</div>
                      <h2>{activePilotProfile.full_name}</h2>
                      {activePilotProfile.nickname && <div className="pilot-profile-nickname">“{activePilotProfile.nickname}”</div>}
                      <div className="pilot-profile-tags">
                        <span>KART #{activePilotProfile.kart_number}</span>
                        {getNationalityInfo(activePilotProfile.nationality_code) && (
                          <span className="pilot-nationality-tag">
                            <img src={getNationalityFlagUrl(activePilotProfile.nationality_code)} alt="" />
                            {getNationalityInfo(activePilotProfile.nationality_code)?.name}
                          </span>
                        )}
                        <span>{teams.find(team => team.id === activePilotProfile.team_id)?.name || 'SEM ESCUDERIA'}</span>
                        <span>POSIÇÃO {activePilotPosition > 0 ? String(activePilotPosition).padStart(2, '0') : '—'}</span>
                      </div>
                    </div>
                    <button type="button" className="pilot-profile-logout" onClick={logoutCircuitPilot}><LogOut size={14} /> SAIR</button>
                  </section>

                  <section className="pilot-profile-stats">
                    <article className="stat-card"><div className="stat-top"><span>PONTOS OFICIAIS</span><Trophy size={16} /></div><div className="stat-value">{activePilotProfile.points}</div><div className="stat-foot">Atualizados pela organização</div></article>
                    <article className="stat-card"><div className="stat-top"><span>VITÓRIAS</span><Flag size={16} /></div><div className="stat-value">{activePilotProfile.wins}</div><div className="stat-foot">Resultados oficiais</div></article>
                    <article className="stat-card"><div className="stat-top"><span>ESCUDERIA</span><Users size={16} /></div><div className="stat-value pilot-team-stat">{teams.find(team => team.id === activePilotProfile.team_id)?.name || '—'}</div><div className="stat-foot">Vínculo administrado pela organização</div></article>
                  </section>

                  <section className="panel pilot-profile-editor">
                    <div className="panel-header">
                      <div><div className="section-kicker">PERSONALIZAÇÃO</div><h3>MEU <span>PERFIL PÚBLICO</span></h3></div>
                      <UserRound size={19} />
                    </div>
                    <div className="pilot-photo-editor">
                      <div className="pilot-photo-preview" style={{ background: teams.find(team => team.id === activePilotProfile.team_id)?.color || '#252c38' }}>
                        {activePilotProfile.photo_url
                          ? <img src={activePilotProfile.photo_url} alt={'Foto atual de ' + activePilotProfile.full_name} />
                          : <UserRound size={30} />}
                      </div>
                      <div className="pilot-photo-copy">
                        <b>MINHA FOTO DE PERFIL</b>
                        <small>Essa imagem aparece no seu cartão público e na identificação do campeonato.</small>
                        <label className="pilot-photo-upload">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={uploadOwnPilotPhoto}
                            disabled={pilotPhotoUploading}
                          />
                          <ImagePlus size={14} />
                          {pilotPhotoUploading ? 'ENVIANDO FOTO...' : activePilotProfile.photo_url ? 'TROCAR MINHA FOTO' : 'ADICIONAR MINHA FOTO'}
                        </label>
                        <small>PNG, JPG ou WEBP · máximo de 5 MB. Somente você pode alterar a foto deste cadastro usando seu código individual.</small>
                      </div>
                    </div>
                    <form className="pilot-profile-form" onSubmit={savePilotPublicProfile}>
                      <label>MEU NÚMERO DO KART
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]{1,3}"
                          maxLength={3}
                          value={pilotProfileKartNumber}
                          onChange={event => setPilotProfileKartNumber(event.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
                          placeholder="Ex.: 27"
                          required
                        />
                        <small>De 0 a 999. O número 00 fica reservado como provisório; números já atribuídos não podem ser repetidos.</small>
                      </label>
                      <div className="pilot-profile-nationality-field">
                        <NationalityPicker
                          value={pilotProfileNationality}
                          onChange={setPilotProfileNationality}
                          label="MINHA NACIONALIDADE"
                        />
                        <small>Escolha sua nacionalidade para exibir a bandeira no seu perfil público e nos cards de pilotos.</small>
                      </div>
                      <label>APELIDO / NOME DE EXIBIÇÃO
                        <input value={pilotProfileNickname} onChange={event => setPilotProfileNickname(event.target.value)} minLength={2} maxLength={24} placeholder="Como quer ser conhecido no campeonato?" />
                        <small>Opcional · de 2 a 24 caracteres</small>
                      </label>
                      <label>MINHA BIOGRAFIA
                        <textarea value={pilotProfileBio} onChange={event => setPilotProfileBio(event.target.value)} maxLength={500} rows={4} placeholder="Conte um pouco sobre você, seu estilo de pilotagem ou seus objetivos na temporada..." />
                        <small>{pilotProfileBio.length}/500 caracteres</small>
                      </label>
                      <label>INSTAGRAM
                        <div className="pilot-instagram-input"><span>@</span><input value={pilotProfileInstagram} onChange={event => setPilotProfileInstagram(event.target.value.replace(/^@/, ''))} maxLength={30} placeholder="seu.usuario" /></div>
                        <small>Informe somente o usuário, sem o link completo.</small>
                      </label>
                      <div className="pilot-profile-form-footer">
                        <p>Você pode atualizar seu número do kart, apelido, biografia e Instagram. Nome oficial, escuderia, pontos e vitórias continuam sob controle da organização.</p>
                        <button type="submit" className="primary-btn" disabled={pilotProfileSaving}>
                          <Check size={15} /> {pilotProfileSaving ? 'SALVANDO PERFIL...' : 'SALVAR MEU PERFIL'}
                        </button>
                      </div>
                    </form>
                  </section>
                </>
              ) : (
                <section className="pilot-login-layout">
                  <div className="panel pilot-login-card">
                    <div className="pilot-login-icon"><Shield size={28} /></div>
                    <div className="section-kicker">ACESSO INDIVIDUAL</div>
                    <h2>ENTRE NA SUA ÁREA</h2>
                    <p>Escolha seu cadastro e informe o código individual fornecido pela organização. Seu acesso libera somente o perfil daquele piloto.</p>
                    <form className="pilot-login-form" onSubmit={verifyCircuitPilotAccess}>
                      <label>SEU NOME
                        <select value={circuitDriverId} onChange={event => selectCircuitPilot(event.target.value)} required>
                          <option value="">Selecione seu cadastro...</option>
                          {drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.full_name} · Kart #{driver.kart_number}</option>)}
                        </select>
                      </label>
                      <label>CÓDIGO INDIVIDUAL
                        <input type="password" autoComplete="off" value={circuitPilotCode} onChange={event => setCircuitPilotCode(event.target.value.toUpperCase())} minLength={8} maxLength={24} placeholder="Digite seu código" required />
                      </label>
                      <button type="submit" className="primary-btn" disabled={circuitPilotVerifying || !circuitDriverId || !circuitPilotCode}>
                        <LogIn size={15} /> {circuitPilotVerifying ? 'VALIDANDO...' : 'ENTRAR NA MINHA ÁREA'}
                      </button>
                    </form>
                    <div className="pilot-login-note"><Shield size={14} /> O código é individual. Não compartilhe com outros participantes.</div>
                  </div>
                  <aside className="panel pilot-login-public">
                    <div className="section-kicker">PERFIL DE PILOTO</div>
                    <h3>O QUE VOCÊ PODE FAZER?</h3>
                    <ul>
                      <li>Definir seu apelido de exibição.</li>
                      <li>Escrever sua biografia de piloto.</li>
                      <li>Adicionar seu Instagram ao perfil público.</li>
                      <li>Acompanhar pontos, vitórias e posição na classificação.</li>
                      <li>Usar o mesmo código para contribuir no circuito interativo.</li>
                    </ul>
                    <p>O público pode ver essas informações, mas só você pode editar os campos pessoais usando seu código individual.</p>
                  </aside>
                </section>
              )}

              {isAdmin && (
                <section className="panel pilot-admin-access">
                  <div className="panel-header">
                    <div><div className="section-kicker">CONTROLE DA ORGANIZAÇÃO</div><h3>GERENCIAR <span>CÓDIGOS DOS PILOTOS</span></h3></div>
                    <Shield size={18} />
                  </div>
                  <form className="pilot-admin-access-form" onSubmit={saveCircuitPilotAccess}>
                    <label>PILOTO
                      <select value={circuitAccessDriverId} onChange={event => setCircuitAccessDriverId(event.target.value)} required>
                        <option value="">Selecione um piloto...</option>
                        {drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.full_name} · Kart #{driver.kart_number}</option>)}
                      </select>
                    </label>
                    <label>CÓDIGO INDIVIDUAL
                      <input value={circuitAccessCode} onChange={event => setCircuitAccessCode(event.target.value.toUpperCase())} maxLength={24} minLength={8} placeholder="Gere um código para este piloto" required />
                    </label>
                    <div className="pilot-admin-code-actions">
                      <button type="button" className="circuit-tool-button" onClick={generateCircuitPilotCode}><Zap size={13} /> GERAR CÓDIGO</button>
                      <button type="submit" className="circuit-tool-button circuit-tool-save" disabled={circuitAccessSaving || !circuitAccessDriverId || !circuitAccessCode}>
                        <Check size={13} /> {circuitAccessSaving ? 'SALVANDO...' : 'DEFINIR / REDEFINIR CÓDIGO'}
                      </button>
                    </div>
                    <p>O código é armazenado somente como hash. Compartilhe-o diretamente com o piloto; para trocar, gere outro código e redefina o acesso. A mesma credencial libera o perfil e as marcações no circuito.</p>
                  </form>
                </section>
              )}
            </>
          )}

          {activePage === 'calendar' && (
            <>
              <PageHeading kicker="ROAD TO THE TITLE" title="ETAPAS & CIRCUITOS" description="Calendário da temporada e mapas interativos dos kartódromos, com referências compartilhadas pelos pilotos." />
              {isAdmin && <div className="admin-hint"><Shield size={15} /> Modo administrador: edite as etapas, publique mapas, desenhe o traçado e modere as marcações dos pilotos.</div>}
              <div className="tab-row circuit-tabs">
                <button className={calendarTab === 'calendar' ? 'tab active-tab' : 'tab'} onClick={() => setCalendarTab('calendar')}>
                  <CalendarDays size={15} /> CALENDÁRIO ({rounds.length})
                </button>
                <button className={calendarTab === 'circuit' ? 'tab active-tab' : 'tab'} onClick={() => setCalendarTab('circuit')}>
                  <Route size={15} /> CIRCUITO INTERATIVO
                </button>
              </div>

              {calendarTab === 'calendar' ? (
                <section className="clt-calendar-board">
                  <div className="clt-calendar-board-heading">
                    <div>
                      <div className="section-kicker">TEMPORADA 2027 · RACE CALENDAR</div>
                      <h2>O CAMINHO <span>ATÉ A BANDEIRADA.</span></h2>
                      <p>As etapas ganham seus locais e datas conforme a organização confirmar o calendário oficial.</p>
                    </div>
                    <div className="clt-calendar-board-count">
                      <strong>{rounds.length.toString().padStart(2, '0')}</strong>
                      <span>ETAPAS</span>
                    </div>
                  </div>
                  <div className="clt-calendar-grid">
                    {rounds.map(round => {
                      const isNextRound = round.id === nextRound?.id
                      const dateNeedsReview = isRoundDatePast(round.race_date) && round.status !== 'completed'
                      const venue = (round.venue || '').trim()
                      const statusLabel = dateNeedsReview ? 'DATA A REVISAR' : getRoundStatusLabel(round.status)
                      const trackHasImage = Boolean(round.circuit_image_url)
                      return (
                        <article
                          className={'clt-calendar-card' + (isNextRound ? ' is-next' : '') + (round.status === 'completed' ? ' is-completed' : '') + (round.status === 'postponed' ? ' is-postponed' : '')}
                          key={round.id}
                        >
                          <div className="clt-calendar-card-top">
                            <span>{String(round.round_number).padStart(2, '0')} <i>/ 12</i></span>
                            {isNextRound ? (
                              <b className="clt-calendar-next-badge"><span /> PRÓXIMA ETAPA</b>
                            ) : (
                              <b className="clt-calendar-status">{statusLabel}</b>
                            )}
                          </div>
                          <div className="clt-calendar-card-title">
                            <div className="clt-calendar-round-symbol"><Flag size={17} /></div>
                            <div>
                              <h3>{venue || round.title}</h3>
                              <p>{round.title.toLocaleUpperCase('pt-BR')} · FÓRMULA CLT 2027</p>
                            </div>
                          </div>
                          <div className="clt-calendar-card-art">
                            {trackHasImage ? (
                              <img src={round.circuit_image_url || ''} alt={'Mapa do circuito da etapa ' + round.round_number} loading="lazy" />
                            ) : (
                              <div className="clt-calendar-track-placeholder">
                                <Route size={31} />
                                <span>TRAÇADO EM BREVE</span>
                              </div>
                            )}
                          </div>
                          <div className="clt-calendar-card-bottom">
                            <div className="clt-calendar-date-block">
                              <span>{dateNeedsReview ? 'REVISAR DATA' : 'DATA DA ETAPA'}</span>
                              <strong>{round.race_date ? formatRoundDate(round.race_date) : 'A DEFINIR'}</strong>
                              {dateNeedsReview && <small>Esta data está no passado.</small>}
                            </div>
                            <button
                              type="button"
                              className="clt-calendar-track-link"
                              onClick={() => {
                                setSelectedCircuitRoundId(round.id)
                                setCalendarTab('circuit')
                              }}
                            >
                              VER CIRCUITO <ArrowUpRight size={14} />
                            </button>
                          </div>
                          {isAdmin && (
                            <div className="clt-calendar-admin-editor">
                              <div className="clt-calendar-admin-heading"><Shield size={13} /> EDIÇÃO DA ORGANIZAÇÃO</div>
                              <div className="round-edit">
                                <label>DATA<input type="date" value={round.race_date || ''} onChange={event => updateLocalRound(round.id, 'race_date', event.target.value)} /></label>
                                <label>LOCAL<input value={round.venue || ''} onChange={event => updateLocalRound(round.id, 'venue', event.target.value)} placeholder="Kartódromo / cidade" /></label>
                                <label>SITUAÇÃO<select value={round.status} onChange={event => updateLocalRound(round.id, 'status', event.target.value)}><option value="upcoming">A definir / próxima</option><option value="completed">Concluída</option><option value="postponed">Adiada</option></select></label>
                                <button className="save-round" onClick={() => saveRound(round)}><Check size={14} /> SALVAR ETAPA</button>
                              </div>
                            </div>
                          )}
                        </article>
                      )
                    })}
                  </div>
                </section>
              ) : (
                <section className="circuit-explorer">
                  <div className="panel circuit-toolbar">
                    <div className="circuit-round-heading">
                      <div>
                        <div className="section-kicker">TRACK SELECTOR</div>
                        <h3>ESCOLHA A ETAPA</h3>
                      </div>
                      <select value={selectedCircuitRound?.id || ''} onChange={event => setSelectedCircuitRoundId(event.target.value)} disabled={!rounds.length}>
                        {rounds.map(round => (
                          <option key={round.id} value={round.id}>
                            ETAPA {String(round.round_number).padStart(2, '0')} · {round.venue || 'LOCAL A DEFINIR'}
                          </option>
                        ))}
                      </select>
                    </div>
                    {selectedCircuitRound && (
                      <div className="circuit-meta">
                        <span><Flag size={13} /> {selectedCircuitRound.venue || 'Kartódromo a definir'}</span>
                        <span><CalendarDays size={13} /> {selectedCircuitRound.race_date ? new Date(selectedCircuitRound.race_date + 'T00:00:00').toLocaleDateString('pt-BR') : 'Data a definir'}</span>
                        <span><MapPin size={13} /> ETAPA {String(selectedCircuitRound.round_number).padStart(2, '0')}</span>
                      </div>
                    )}
                  </div>

                  {selectedCircuitRound && (
                    <section className="clt-track-hud">
                      <div className="clt-track-hud-main">
                        <div className="clt-track-hud-eyebrow"><span /> CIRCUIT CONTROL · ETAPA {String(selectedCircuitRound.round_number).padStart(2, '0')}</div>
                        <h2>{(selectedCircuitRound.venue || '').trim() || 'KARTÓDROMO A DEFINIR'}</h2>
                        <p>{selectedCircuitRound.title} · TEMPORADA 2027</p>
                        <div className="clt-track-hud-date"><CalendarDays size={14} /> {selectedCircuitRound.race_date ? formatRoundDate(selectedCircuitRound.race_date) : 'DATA A DEFINIR'}</div>
                      </div>
                      <div className="clt-track-hud-stats">
                        <article><span>MARCAÇÕES</span><strong>{circuitAnnotations.length.toString().padStart(2, '0')}</strong><small>REGISTROS DA PISTA</small></article>
                        <article><span>TRAÇADO</span><strong>{(selectedCircuitRound.circuit_path || []).length > 1 ? 'OK' : '—'}</strong><small>{(selectedCircuitRound.circuit_path || []).length > 1 ? 'PERCURSO MAPEADO' : 'AGUARDANDO MAPA'}</small></article>
                        <article><span>STATUS</span><strong>{selectedCircuitRound.status === 'completed' ? 'FINAL' : selectedCircuitRound.status === 'postponed' ? 'ADIADA' : 'ABERTA'}</strong><small>{selectedCircuitRound.status === 'completed' ? 'ETAPA CONCLUÍDA' : selectedCircuitRound.status === 'postponed' ? 'NOVA DATA PENDENTE' : 'CALENDÁRIO PROVISÓRIO'}</small></article>
                      </div>
                    </section>
                  )}

                  {selectedCircuitRound?.circuit_image_url ? (
                    <div className="circuit-layout-grid">
                      <div className="panel circuit-map-panel">
                        <div className="panel-header circuit-map-header">
                          <div>
                            <div className="section-kicker">TRACK LAYOUT · INTERACTIVE MAP</div>
                            <h3>{(selectedCircuitRound.venue || '').trim() || 'MAPA DO CIRCUITO'} <span>· ETAPA {String(selectedCircuitRound.round_number).padStart(2, '0')}</span></h3>
                          </div>
                          <span className="circuit-live-indicator"><span /> COMPARTILHADO</span>
                        </div>
                        <div
                          className={'circuit-map-canvas ' + (isDrawingCircuitPath ? 'is-drawing' : circuitPilotVerified ? 'is-pilot-ready' : 'is-view-only')}
                          style={{ aspectRatio: circuitAspectRatio }}
                          onClick={isDrawingCircuitPath || circuitPilotVerified ? handleCircuitMapClick : undefined}
                          role={isDrawingCircuitPath || circuitPilotVerified ? 'application' : 'img'}
                          aria-label={circuitPilotVerified ? 'Mapa interativo do circuito. Clique para adicionar uma marcação.' : 'Mapa do circuito em modo de visualização pública.'}
                        >
                          <div className="clt-circuit-canvas-label">
                            <span>FÓRMULA CLT · TRACK DATA</span>
                            <b>{isDrawingCircuitPath ? 'MODO DE DESENHO ATIVO' : circuitPilotVerified ? 'PILOTO CONECTADO · TOQUE PARA MARCAR' : 'MAPA PÚBLICO · SOMENTE VISUALIZAÇÃO'}</b>
                          </div>
                          <img
                            src={selectedCircuitRound.circuit_image_url}
                            alt={'Mapa do circuito da etapa ' + selectedCircuitRound.round_number}
                            onLoad={event => setCircuitAspectRatio(event.currentTarget.naturalWidth + ' / ' + event.currentTarget.naturalHeight)}
                          />
                          <svg className="circuit-map-overlay" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
                            {(isDrawingCircuitPath ? circuitPathDraft : selectedCircuitRound.circuit_path || []).length > 1 && (
                              <polyline
                                points={(isDrawingCircuitPath ? circuitPathDraft : selectedCircuitRound.circuit_path || []).map(point => (point.x * 10) + ',' + (point.y * 10)).join(' ')}
                                fill="none"
                                stroke="#f02f43"
                                strokeWidth="9"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                opacity=".92"
                              />
                            )}
                            {(isDrawingCircuitPath ? circuitPathDraft : selectedCircuitRound.circuit_path || []).map((point, index) => (
                              <circle key={'trace-' + index} cx={point.x * 10} cy={point.y * 10} r="9" fill={index === 0 ? '#ffffff' : '#f02f43'} stroke="#11151d" strokeWidth="4" />
                            ))}
                          </svg>
                          {circuitAnnotations.map(annotation => {
                            const meta = CIRCUIT_ANNOTATION_META[annotation.annotation_type]
                            return (
                              <button
                                key={annotation.id}
                                type="button"
                                className={'circuit-marker ' + (activeCircuitAnnotationId === annotation.id ? 'is-selected' : '')}
                                style={{ left: annotation.x_pct + '%', top: annotation.y_pct + '%', background: meta.color }}
                                onClick={event => {
                                  event.stopPropagation()
                                  setActiveCircuitAnnotationId(annotation.id)
                                  setCircuitAnnotationPoint(null)
                                }}
                                title={meta.label + ' — ' + annotation.description}
                                aria-label={meta.label + ' marcada por ' + (drivers.find(driver => driver.id === annotation.driver_id)?.full_name || 'piloto')}
                              >
                                {meta.symbol}
                              </button>
                            )
                          })}
                          {circuitAnnotationPoint && !isDrawingCircuitPath && (
                            <span
                              className="circuit-pending-marker"
                              style={{ left: circuitAnnotationPoint.x + '%', top: circuitAnnotationPoint.y + '%' }}
                              title="Posição selecionada"
                            />
                          )}
                        </div>

                        <div className="circuit-map-legend">
                          {(Object.keys(CIRCUIT_ANNOTATION_META) as CircuitAnnotationType[]).map(type => (
                            <span key={type}>
                              <i style={{ background: CIRCUIT_ANNOTATION_META[type].color }}>{CIRCUIT_ANNOTATION_META[type].symbol}</i>
                              {CIRCUIT_ANNOTATION_META[type].label}
                            </span>
                          ))}
                        </div>

                        {isAdmin && (
                          <div className="circuit-admin-tools">
                            <label className="circuit-upload-label">
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                onChange={event => uploadCircuitMap(selectedCircuitRound.id, event)}
                                disabled={uploadingCircuitRoundId === selectedCircuitRound.id}
                              />
                              <ImagePlus size={15} />
                              {uploadingCircuitRoundId === selectedCircuitRound.id ? 'ENVIANDO MAPA...' : 'TROCAR MAPA DO CIRCUITO'}
                            </label>
                            {!isDrawingCircuitPath ? (
                              <button type="button" className="circuit-tool-button" onClick={() => {
                                setCircuitPathDraft(selectedCircuitRound.circuit_path || [])
                                setIsDrawingCircuitPath(true)
                                setCircuitAnnotationPoint(null)
                              }}>
                                <Route size={14} /> DESENHAR / EDITAR TRAÇADO
                              </button>
                            ) : (
                              <>
                                <button type="button" className="circuit-tool-button" onClick={() => setCircuitPathDraft(current => current.slice(0, -1))} disabled={!circuitPathDraft.length}>
                                  <ArrowLeftRight size={14} /> DESFAZER PONTO
                                </button>
                                <button type="button" className="circuit-tool-button circuit-tool-save" onClick={saveCircuitPath} disabled={circuitPathDraft.length < 2}>
                                  <Check size={14} /> SALVAR TRAÇADO ({circuitPathDraft.length} PONTOS)
                                </button>
                                <button type="button" className="circuit-tool-button" onClick={() => {
                                  setCircuitPathDraft(selectedCircuitRound.circuit_path || [])
                                  setIsDrawingCircuitPath(false)
                                }}>
                                  <X size={14} /> CANCELAR
                                </button>
                              </>
                            )}
                            {(selectedCircuitRound.circuit_path || []).length > 0 && !isDrawingCircuitPath && (
                              <button type="button" className="circuit-tool-button circuit-tool-danger" onClick={clearCircuitPath}>
                                <Trash2 size={14} /> REMOVER TRAÇADO
                              </button>
                            )}
                            <p>Para desenhar, clique na pista em sequência, acompanhando o sentido da volta. O traçado fica salvo e visível para todos.</p>
                          </div>
                        )}
                      </div>

                      <aside className="circuit-side-column">
                        <section className="panel circuit-note-panel">
                          <div className="panel-header">
                            <div>
                              <div className="section-kicker">PILOT FEEDBACK</div>
                              <h3>MARCAÇÕES <span>DA PISTA</span></h3>
                            </div>
                            <span className="round-badge">{circuitAnnotations.length} PONTOS</span>
                          </div>

                          {circuitPilotVerified ? (
                            <div className="circuit-pilot-session">
                              <div>
                                <span className="circuit-pilot-session-dot" />
                                <span><b>{drivers.find(driver => driver.id === circuitDriverId)?.full_name || 'Piloto'}</b><small>ACESSO DE PILOTO ATIVO</small></span>
                              </div>
                              <button type="button" onClick={logoutCircuitPilot}>SAIR <LogOut size={13} /></button>
                            </div>
                          ) : (
                            <form className="circuit-pilot-login" onSubmit={verifyCircuitPilotAccess}>
                              <div className="circuit-pilot-login-heading"><Shield size={17} /><span><b>ÁREA EXCLUSIVA DOS PILOTOS</b><small>Entre com seu cadastro e código individual.</small></span></div>
                              <label>SEU CADASTRO
                                <select value={circuitDriverId} onChange={event => selectCircuitPilot(event.target.value)} required>
                                  <option value="">Selecione seu nome...</option>
                                  {drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.full_name} · Kart #{driver.kart_number}</option>)}
                                </select>
                              </label>
                              <label>CÓDIGO INDIVIDUAL
                                <input type="password" autoComplete="off" value={circuitPilotCode} onChange={event => setCircuitPilotCode(event.target.value.toUpperCase())} placeholder="Código fornecido pela organização" minLength={8} maxLength={24} required />
                              </label>
                              <button type="submit" className="primary-btn" disabled={circuitPilotVerifying || !circuitDriverId || !circuitPilotCode}>
                                <LogIn size={14} /> {circuitPilotVerifying ? 'VALIDANDO...' : 'ENTRAR COMO PILOTO'}
                              </button>
                              <small>Visitantes podem consultar o mapa e os registros, mas somente pilotos com código individual conseguem publicar novas marcações.</small>
                            </form>
                          )}

                          {isAdmin && (
                            <form className="circuit-admin-access" onSubmit={saveCircuitPilotAccess}>
                              <div className="circuit-admin-access-title"><Shield size={14} /> CONFIGURAR ACESSO DOS PILOTOS</div>
                              <label>PILOTO
                                <select value={circuitAccessDriverId} onChange={event => setCircuitAccessDriverId(event.target.value)} required>
                                  <option value="">Selecione um piloto...</option>
                                  {drivers.map(driver => <option key={driver.id} value={driver.id}>{driver.full_name} · Kart #{driver.kart_number}</option>)}
                                </select>
                              </label>
                              <label>CÓDIGO INDIVIDUAL (8–24 CARACTERES)
                                <input type="text" autoComplete="off" value={circuitAccessCode} onChange={event => setCircuitAccessCode(event.target.value.toUpperCase())} placeholder="Gere ou informe um código" minLength={8} maxLength={24} required />
                              </label>
                              <div className="circuit-admin-access-actions">
                                <button type="button" className="circuit-tool-button" onClick={generateCircuitPilotCode}><Zap size={13} /> GERAR CÓDIGO</button>
                                <button type="submit" className="circuit-tool-button circuit-tool-save" disabled={circuitAccessSaving || !circuitAccessDriverId || !circuitAccessCode}>
                                  <Check size={13} /> {circuitAccessSaving ? 'SALVANDO...' : 'DEFINIR / REDEFINIR'}
                                </button>
                              </div>
                              <small>Compartilhe o código diretamente com o piloto. O banco armazena somente o hash; o código não pode ser recuperado, apenas redefinido.</small>
                            </form>
                          )}

                          {circuitAnnotationPoint && circuitPilotVerified ? (
                            <form className="circuit-annotation-form" onSubmit={submitCircuitAnnotation}>
                              <div className="circuit-form-title"><MapPin size={15} /> NOVA MARCAÇÃO · {circuitAnnotationPoint.x.toFixed(1)}%, {circuitAnnotationPoint.y.toFixed(1)}%</div>
                              <div className="circuit-locked-pilot"><UserRound size={14} /> {drivers.find(driver => driver.id === circuitDriverId)?.full_name || 'Piloto autenticado'}</div>
                              <label>TIPO DE MARCAÇÃO
                                <select value={circuitAnnotationType} onChange={event => setCircuitAnnotationType(event.target.value as CircuitAnnotationType)}>
                                  {(Object.keys(CIRCUIT_ANNOTATION_META) as CircuitAnnotationType[]).map(type => <option key={type} value={type}>{CIRCUIT_ANNOTATION_META[type].label}</option>)}
                                </select>
                              </label>
                              {circuitAnnotationType === 'speed' && (
                                <label>PICO DE VELOCIDADE (KM/H)
                                  <input type="number" inputMode="numeric" min="5" max="150" value={circuitSpeed} onChange={event => setCircuitSpeed(event.target.value)} placeholder="Ex.: 72" required />
                                </label>
                              )}
                              <label>OBSERVAÇÃO
                                <textarea value={circuitDescription} onChange={event => setCircuitDescription(event.target.value)} minLength={4} maxLength={240} rows={3} placeholder="Conte o que aconteceu ou a referência deste ponto..." required />
                              </label>
                              <div className="circuit-form-actions">
                                <button type="button" className="circuit-tool-button" onClick={() => setCircuitAnnotationPoint(null)}>CANCELAR</button>
                                <button type="submit" className="primary-btn" disabled={circuitSubmitting || !fanVoterKey}>
                                  <Check size={14} /> {circuitSubmitting ? 'PUBLICANDO...' : 'PUBLICAR MARCAÇÃO'}
                                </button>
                              </div>
                              <small>O código individual é validado no banco antes de cada registro. Limite de uma marcação a cada 30 segundos por navegador.</small>
                            </form>
                          ) : selectedCircuitAnnotation ? (
                            <div className="circuit-selected-note">
                              <div className="circuit-selected-type" style={{ color: CIRCUIT_ANNOTATION_META[selectedCircuitAnnotation.annotation_type].color }}>
                                {CIRCUIT_ANNOTATION_META[selectedCircuitAnnotation.annotation_type].symbol} {CIRCUIT_ANNOTATION_META[selectedCircuitAnnotation.annotation_type].label}
                              </div>
                              <strong>{drivers.find(driver => driver.id === selectedCircuitAnnotation.driver_id)?.full_name || 'Piloto'}</strong>
                              {selectedCircuitAnnotation.speed_kmh && <div className="circuit-speed-value">{selectedCircuitAnnotation.speed_kmh} <small>KM/H</small></div>}
                              <p>{selectedCircuitAnnotation.description}</p>
                              <small>{new Date(selectedCircuitAnnotation.created_at).toLocaleString('pt-BR')}</small>
                              {isAdmin && <button type="button" className="circuit-delete-note" onClick={() => deleteCircuitAnnotation(selectedCircuitAnnotation.id)}><Trash2 size={13} /> REMOVER MARCAÇÃO</button>}
                            </div>
                          ) : (
                            <div className="circuit-map-help">
                              <MapPin size={24} />
                              <strong>MARQUE UM PONTO NA PISTA</strong>
                              <p>O público pode consultar o circuito e as contribuições. Pilotos com código individual podem entrar para registrar batidas, velocidades, ultrapassagens e referências.</p>
                            </div>
                          )}
                        </section>

                        <section className="panel circuit-annotation-list">
                          <div className="panel-header"><div><div className="section-kicker">TRACK NOTES</div><h3>ÚLTIMAS CONTRIBUIÇÕES</h3></div><span className="round-badge">{circuitAnnotations.length}</span></div>
                          {circuitLoading ? <div className="circuit-list-empty">CARREGANDO MARCAÇÕES...</div> :
                            circuitAnnotations.length === 0 ? <div className="circuit-list-empty">Ainda não há marcações. Seja o primeiro a contribuir!</div> :
                              [...circuitAnnotations].reverse().map(annotation => {
                                const meta = CIRCUIT_ANNOTATION_META[annotation.annotation_type]
                                const driver = drivers.find(item => item.id === annotation.driver_id)
                                return (
                                  <button
                                    type="button"
                                    key={annotation.id}
                                    className={'circuit-note-row ' + (activeCircuitAnnotationId === annotation.id ? 'is-active' : '')}
                                    onClick={() => {
                                      setActiveCircuitAnnotationId(annotation.id)
                                      setCircuitAnnotationPoint(null)
                                    }}
                                  >
                                    <i style={{ background: meta.color }}>{meta.symbol}</i>
                                    <span><b>{driver?.full_name || 'Piloto'}</b><small>{meta.label} · {new Date(annotation.created_at).toLocaleDateString('pt-BR')}</small></span>
                                    {annotation.speed_kmh && <strong>{annotation.speed_kmh}<small> km/h</small></strong>}
                                  </button>
                                )
                              })}
                          <p className="circuit-refresh-note">Atualização automática a cada 30 segundos. As marcações são públicas para consulta. Somente pilotos autenticados podem criar novos registros.</p>
                        </section>
                      </aside>
                    </div>
                  ) : (
                    <section className="panel circuit-empty-state">
                      <div className="circuit-empty-icon"><Route size={36} /></div>
                      <div className="section-kicker">CIRCUIT DATA · EM CONFIGURAÇÃO</div>
                      <h3>O TRAÇADO ESTÁ A CAMINHO.</h3>
                      <p>Assim que a organização publicar a imagem deste kartódromo, o mapa interativo e as marcações dos pilotos ficarão disponíveis aqui.</p>
                      {isAdmin ? (
                        <label className="circuit-upload-label circuit-empty-upload">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={event => selectedCircuitRound && uploadCircuitMap(selectedCircuitRound.id, event)}
                            disabled={!selectedCircuitRound || uploadingCircuitRoundId === selectedCircuitRound?.id}
                          />
                          <ImagePlus size={15} />
                          {uploadingCircuitRoundId === selectedCircuitRound?.id ? 'ENVIANDO MAPA...' : 'PUBLICAR IMAGEM DA PISTA'}
                        </label>
                      ) : (
                        <small>O mapa e o traçado serão disponibilizados pela organização.</small>
                      )}
                    </section>
                  )}
                  <p className="circuit-public-note"><AlertTriangle size={13} /> As marcações são contribuições dos participantes, não telemetria oficial. Picos de velocidade são informados manualmente e dependem da precisão de quem enviou.</p>
                </section>
              )}
            </>
          )}

          <footer><span>FÓRMULA CLT 2027</span><span>FEITO PARA QUEM VIVE A CORRIDA. <b>●</b></span></footer>
        </div>
      </main>

      {showLogin && <div className="modal-backdrop" onClick={() => setShowLogin(false)}><section className="login-modal" onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => setShowLogin(false)} aria-label="Fechar"><X size={18} /></button><div className="login-symbol"><Shield size={23} /></div><div className="section-kicker">ACESSO PROTEGIDO</div><h2>ADMINISTRAÇÃO</h2>{demoMode ? <><p>O acesso administrativo será liberado depois que o banco Supabase for conectado ao projeto. Nenhuma senha é armazenada no site.</p><div className="setup-note">Próximo passo: configurar o projeto Supabase e cadastrar sua conta na lista de administradores.</div></> : <form className="login-form" onSubmit={handleLogin}><label>E-mail<input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="seu@email.com" required /></label><label>Senha<input type="password" value={password} onChange={event => setPassword(event.target.value)} placeholder="Sua senha" required /></label>{loginError && <div className="login-error">{loginError}</div>}<button className="primary-btn" disabled={saving}><LogIn size={15} /> {saving ? 'ENTRANDO...' : 'ENTRAR'}</button></form>}</section></div>}

      {loading && <div className="loading-indicator">CARREGANDO CAMPEONATO...</div>}
      {toast && <div className="toast"><Check size={15} /> {toast}</div>}
    </div>
  )
}


function FanActions({
  driverId,
  stats,
  busy,
  onToggle,
}: {
  driverId: string
  stats: FanStats
  busy: boolean
  onToggle: (driverId: string, reaction: 'like' | 'favorite') => void
}) {
  return (
    <div className="fan-actions">
      <button
        className={'fan-action fan-like-action ' + (stats.viewerLiked ? 'is-active' : '')}
        onClick={() => onToggle(driverId, 'like')}
        disabled={busy}
        aria-pressed={stats.viewerLiked}
        title={stats.viewerLiked ? 'Remover curtida' : 'Curtir piloto'}
      >
        <ThumbsUp size={15} />
        <strong>{stats.likes}</strong>
        <span>{stats.viewerLiked ? 'CURTIDO' : 'CURTIR'}</span>
      </button>
      <button
        className={'fan-action fan-favorite-action ' + (stats.viewerFavorited ? 'is-active' : '')}
        onClick={() => onToggle(driverId, 'favorite')}
        disabled={busy}
        aria-pressed={stats.viewerFavorited}
        title={stats.viewerFavorited ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
      >
        <Star size={15} />
        <strong>{stats.favorites}</strong>
        <span>{stats.viewerFavorited ? 'FAVORITO' : 'FAVORITAR'}</span>
      </button>
    </div>
  )
}


function DriverIdentity({ driver, team }: { driver: Driver; team: Team | undefined }) {
  return (
    <div className="driver-cell">
      <span className="driver-photo-mini">
        {driver.photo_url ? <img src={driver.photo_url} alt="" loading="lazy" /> : <UserRound size={13} />}
      </span>
      <span
        className="driver-team-mini"
        title={team?.name || 'Sem equipe'}
        style={{ background: team?.color || '#252c38' }}
      >
        {getTeamIconSrc(team)
          ? <img src={getTeamIconSrc(team)} alt="" loading="lazy" />
          : <Flag size={12} />}
      </span>
      <span className="driver-stripe" style={{ background: team?.color || '#777' }} />
      <span className="driver-identity-name">{driver.full_name}{driver.nickname && <small>{driver.nickname}</small>}</span>
    </div>
  )
}

function PageHeading({ kicker, title, description }: { kicker: string; title: string; description: string }) {
  return <section className="page-heading"><div className="section-kicker">{kicker}</div><h1>{title}</h1><p>{description}</p></section>
}

export default App
