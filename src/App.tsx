import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  Activity, ArrowUpRight, CalendarDays, Check, ChevronDown, Flag,
  Gauge, LogIn, LogOut, Menu, Plus, Shield, Trash2, Trophy,
  Users, X, Zap, ImagePlus, UserRound
} from 'lucide-react'
import { supabase } from './lib/supabase'

type Driver = {
  id: string
  full_name: string
  kart_number: string
  team_id: string | null
  points: number
  wins: number
  active: boolean
  photo_url: string | null
}
type Team = { id: string; name: string; color: string; image_url: string | null }
type Round = {
  id: string
  round_number: number
  title: string
  race_date: string | null
  venue: string | null
  status: 'upcoming' | 'completed' | 'postponed' | string
}

const DEFAULT_ROUNDS: Round[] = Array.from({ length: 12 }, (_, index) => ({
  id: String(index + 1),
  round_number: index + 1,
  title: 'Etapa ' + String(index + 1).padStart(2, '0'),
  race_date: null,
  venue: null,
  status: 'upcoming',
}))

type Page = 'overview' | 'standings' | 'people' | 'calendar'

function App() {
  const [activePage, setActivePage] = useState<Page>('overview')
  const [peopleTab, setPeopleTab] = useState<'drivers' | 'teams'>('drivers')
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
  const [uploadingDriverId, setUploadingDriverId] = useState<string | null>(null)
  const [toast, setToast] = useState('')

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
      setRounds(((roundResult.data || []) as Round[]).length ? (roundResult.data as Round[]) : DEFAULT_ROUNDS)
    }
    setLoading(false)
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
  const nextRound = rounds.find(round => round.status === 'upcoming') || rounds.find(round => round.status !== 'completed')
  const leader = sortedDrivers[0]

  function notify(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(''), 4500)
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

  async function handleLogout() {
    if (supabase) await supabase.auth.signOut()
    setIsAdmin(false)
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

  function navigate(page: Page) {
    setActivePage(page)
    setMobileOpen(false)
  }

  const navItems = [
    { page: 'overview' as Page, label: 'Visão geral', icon: Gauge },
    { page: 'standings' as Page, label: 'Classificação', icon: Trophy },
    { page: 'people' as Page, label: 'Pilotos & equipes', icon: Users },
    { page: 'calendar' as Page, label: 'Calendário', icon: CalendarDays },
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
          <div className="breadcrumb">CAMPEONATO <span>/</span> <b>{navItems.find(item => item.page === activePage)?.label.toUpperCase()}</b></div>
          <div className="topbar-right">
            {demoMode && <span className="mode-label">MODO DE CONFIGURAÇÃO</span>}
            {isAdmin && <span className="admin-session"><Shield size={13} /> ADMIN</span>}
            <span className="season-label">TEMPORADA 2027</span><div className="avatar">CLT</div>
          </div>
        </header>

        <div className="content">
          {activePage === 'overview' && (
            <>
              <section className="hero">
                <div className="hero-copy">
                  <div className="eyebrow"><span /> A TEMPORADA COMEÇA AQUI</div>
                  <h1>ONDE A<br /><em>DISPUTA</em> ACONTECE.</h1>
                  <p>Velocidade, estratégia e rivalidade. Acompanhe tudo sobre a temporada 2027 da Fórmula CLT.</p>
                  <div className="hero-actions"><button onClick={() => navigate('standings')} className="primary-btn">VER CLASSIFICAÇÃO <ArrowUpRight size={16} /></button><button className="text-btn" onClick={() => navigate('calendar')}>CALENDÁRIO <span>↗</span></button></div>
                </div>
                <div className="hero-visual"><div className="hero-number">27</div><div className="speed-line line-one" /><div className="speed-line line-two" /><div className="speed-line line-three" /><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="hero-chip"><Zap size={14} fill="currentColor" /> FULL THROTTLE</div><div className="hero-caption">FORMULA CLT <span>•</span> 2027</div></div>
                <div className="hero-stamp">F<br />CLT</div>
              </section>

              <section className="section-heading"><div><div className="section-kicker">CENTRAL DA TEMPORADA</div><h2>PAINEL DO CAMPEONATO</h2></div><div className="updated"><span /> {demoMode ? 'AGUARDANDO CONEXÃO DO BANCO' : 'DADOS DO CAMPEONATO'}</div></section>
              <section className="stats-grid">
                <article className="stat-card"><div className="stat-top"><span>PILOTOS INSCRITOS</span><Users size={17} /></div><div className="stat-value">{drivers.length}<small> pilotos</small></div><div className="stat-foot">Cadastros ativos</div></article>
                <article className="stat-card"><div className="stat-top"><span>ETAPAS NO CALENDÁRIO</span><CalendarDays size={17} /></div><div className="stat-value">{rounds.length}<small> etapas</small></div><div className="stat-foot">Temporada 2027</div></article>
                <article className="stat-card"><div className="stat-top"><span>LÍDER DO CAMPEONATO</span><Trophy size={17} /></div><div className="stat-value stat-name">{leader?.full_name || 'A definir'}</div><div className="stat-foot">{leader ? leader.points + ' pontos' : 'Aguardando primeira corrida'}</div></article>
                <article className="stat-card"><div className="stat-top"><span>PRÓXIMA ETAPA</span><Flag size={17} /></div><div className="stat-value">{nextRound ? String(nextRound.round_number).padStart(2, '0') : '—'}<small> / 12</small></div><div className="stat-foot">{nextRound?.race_date ? new Date(nextRound.race_date + 'T00:00:00').toLocaleDateString('pt-BR') : 'Data a definir'}</div></article>
              </section>

              <section className="dashboard-grid">
                <article className="panel standings-panel">
                  <div className="panel-header"><div><div className="section-kicker">DISPUTA PELO TÍTULO</div><h3>CLASSIFICAÇÃO <span>DE PILOTOS</span></h3></div><button className="view-all" onClick={() => navigate('standings')}>VER GERAL <ArrowUpRight size={15} /></button></div>
                  <div className="table-wrap"><table><thead><tr><th>POS.</th><th>PILOTO</th><th>EQUIPE</th><th>VITÓRIAS</th><th className="points-head">PTS.</th></tr></thead><tbody>
                    {sortedDrivers.slice(0, 5).map((driver, index) => <tr key={driver.id}><td><span className={index === 0 ? 'position first' : 'position'}>{String(index + 1).padStart(2, '0')}</span></td><td><DriverIdentity driver={driver} team={teams.find(team => team.id === driver.team_id)} /></td><td className="muted-cell">{teams.find(team => team.id === driver.team_id)?.name || 'Sem equipe'}</td><td className="muted-cell">{isAdmin ? <input className="score-input" aria-label={'Vitórias de ' + driver.full_name} type="number" min="0" step="1" defaultValue={driver.wins} onBlur={event => updateDriverStat(driver.id, 'wins', event.currentTarget.value)} /> : driver.wins}</td><td className="points-cell">{isAdmin ? <input className="score-input points-input" aria-label={'Pontos de ' + driver.full_name} type="number" min="0" step="1" defaultValue={driver.points} onBlur={event => updateDriverStat(driver.id, 'points', event.currentTarget.value)} /> : driver.points}</td></tr>)}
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
              <section className="panel calendar-panel"><div className="panel-header"><div><div className="section-kicker">ROAD TO THE TITLE</div><h3>CALENDÁRIO <span>2027</span></h3></div><button className="view-all" onClick={() => navigate('calendar')}>TODAS AS ETAPAS <ArrowUpRight size={15} /></button></div><div className="rounds-grid">{rounds.slice(0, 6).map(round => <div className={'round-card ' + (round.status === 'upcoming' && round.round_number === nextRound?.round_number ? 'round-next' : '')} key={round.id}><div className="round-top"><span>ETAPA {String(round.round_number).padStart(2, '0')}</span>{round.round_number === nextRound?.round_number && <span className="round-dot" />}</div><strong>{round.status === 'completed' ? 'CONCLUÍDA' : round.status === 'postponed' ? 'ADIADA' : 'A DEFINIR'}</strong><div className="round-bottom"><span>{round.venue || 'LOCAL A DEFINIR'}</span><span>{String(round.round_number).padStart(2, '0')} / 12</span></div></div>)}</div></section>
            </>
          )}

          {activePage === 'standings' && (
            <>
              <PageHeading kicker="DISPUTA PELO TÍTULO" title="CLASSIFICAÇÃO" description="Acompanhe a pontuação dos pilotos na temporada 2027." />
              <section className="panel full-panel">
                <div className="panel-header"><div><div className="section-kicker">RANKING OFICIAL</div><h3>PILOTOS <span>2027</span></h3></div><div className="round-badge">{drivers.length} PILOTOS</div></div>
                <div className="table-wrap"><table><thead><tr><th>POS.</th><th>Nº</th><th>PILOTO</th><th>EQUIPE</th><th>VITÓRIAS</th><th className="points-head">PONTOS</th></tr></thead><tbody>{sortedDrivers.map((driver, index) => <tr key={driver.id}><td><span className={index === 0 ? 'position first' : 'position'}>{String(index + 1).padStart(2, '0')}</span></td><td className="number-cell">{driver.kart_number}</td><td><DriverIdentity driver={driver} team={teams.find(team => team.id === driver.team_id)} /></td><td className="muted-cell">{teams.find(team => team.id === driver.team_id)?.name || 'Sem equipe'}</td><td className="muted-cell">{driver.wins}</td><td className="points-cell">{driver.points}</td></tr>)}{sortedDrivers.length === 0 && <tr><td colSpan={6} className="empty-cell">A classificação aparecerá aqui quando os pilotos forem cadastrados.</td></tr>}</tbody></table></div>
                <div className="panel-note"><Activity size={14} /> Os critérios oficiais de pontuação serão aplicados após a confirmação do regulamento.</div>
              </section>
            </>
          )}

          {activePage === 'people' && (
            <>
              <PageHeading kicker="GRID DE LARGADA" title="PILOTOS & EQUIPES" description="Gerencie os participantes e as equipes inscritas no campeonato." />
              <div className="tab-row"><button className={peopleTab === 'drivers' ? 'tab active-tab' : 'tab'} onClick={() => setPeopleTab('drivers')}> <Users size={15} /> PILOTOS ({drivers.length})</button><button className={peopleTab === 'teams' ? 'tab active-tab' : 'tab'} onClick={() => setPeopleTab('teams')}><Flag size={15} /> EQUIPES ({teams.length})</button></div>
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
                            ? <img src={driver.photo_url} alt={'Foto de ' + driver.full_name} loading="lazy" />
                            : <div className="driver-photo-placeholder"><UserRound size={42} /><span>FOTO DO PILOTO</span></div>}
                          <div className="driver-card-number">#{driver.kart_number}</div>
                          <div
                            className="driver-team-emblem"
                            title={team?.name || 'Sem equipe'}
                            style={{ background: team?.color || '#252c38' }}
                          >
                            {team?.image_url
                              ? <img src={team.image_url} alt={'Escuderia ' + team.name} loading="lazy" />
                              : <Flag size={19} />}
                          </div>
                        </div>
                        <div className="driver-card-info">
                          <div className="driver-team-label"><span style={{ background: team?.color || '#697386' }} />{team?.name || 'SEM EQUIPE'}</div>
                          <h3>{driver.full_name}</h3>
                          <div className="driver-card-stats">
                            <span><Trophy size={13} /> {driver.points} PTS</span>
                            <span><Flag size={13} /> {driver.wins} VITÓRIAS</span>
                          </div>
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
                : <section className="team-grid">{teams.map(team => (
                    <article className="panel team-card" key={team.id}>
                      <div className="team-emblem" style={{ background: team.color }}>
                        {team.image_url
                          ? <img src={team.image_url} alt={'Imagem da escuderia ' + team.name} loading="lazy" />
                          : <div className="team-placeholder"><Flag size={22} /><span>IDENTIDADE DA ESCUDERIA</span></div>}
                      </div>
                      <div className="team-info">
                        <strong>{team.name}</strong>
                        <span>{drivers.filter(driver => driver.team_id === team.id).length} piloto(s) inscrito(s)</span>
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
                      </div>
                      {isAdmin && <button className="icon-button danger" onClick={() => removeTeam(team.id)} title="Remover equipe"><Trash2 size={15} /></button>}
                    </article>
                  ))}{teams.length === 0 && <div className="panel empty-state">Nenhuma equipe cadastrada ainda.</div>}</section>}
            </>
          )}

          {activePage === 'calendar' && (
            <>
              <PageHeading kicker="ROAD TO THE TITLE" title="CALENDÁRIO 2027" description="As 12 etapas da temporada. Datas e locais serão confirmados pela organização." />
              {isAdmin && <div className="admin-hint"><Shield size={15} /> Modo administrador: edite data, local e situação de cada etapa e salve as alterações.</div>}
              <section className="round-list">{rounds.map(round => <article className="panel round-row" key={round.id}><div className="round-index"><span>ETAPA</span><strong>{String(round.round_number).padStart(2, '0')}</strong></div><div className="round-main"><div className="round-heading"><h3>{round.title}</h3><span className={'status-pill ' + (round.status === 'completed' ? 'status-done' : round.status === 'postponed' ? 'status-delayed' : 'status-active')}>{round.status === 'completed' ? 'CONCLUÍDA' : round.status === 'postponed' ? 'ADIADA' : 'A DEFINIR'}</span></div>{isAdmin ? <div className="round-edit"><label>Data<input type="date" value={round.race_date || ''} onChange={event => updateLocalRound(round.id, 'race_date', event.target.value)} /></label><label>Local<input value={round.venue || ''} onChange={event => updateLocalRound(round.id, 'venue', event.target.value)} placeholder="Kartódromo / cidade" /></label><label>Situação<select value={round.status} onChange={event => updateLocalRound(round.id, 'status', event.target.value)}><option value="upcoming">A definir / próxima</option><option value="completed">Concluída</option><option value="postponed">Adiada</option></select></label><button className="save-round" onClick={() => saveRound(round)}><Check size={14} /> SALVAR</button></div> : <div className="round-details"><span><CalendarDays size={14} /> {round.race_date ? new Date(round.race_date + 'T00:00:00').toLocaleDateString('pt-BR') : 'Data a definir'}</span><span><Flag size={14} /> {round.venue || 'Local a definir'}</span></div>}</div></article>)}</section>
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
        {team?.image_url
          ? <img src={team.image_url} alt={team.name + ' - escuderia'} loading="lazy" />
          : <Flag size={12} />}
      </span>
      <span className="driver-stripe" style={{ background: team?.color || '#777' }} />
      <span className="driver-identity-name">{driver.full_name}</span>
    </div>
  )
}

function PageHeading({ kicker, title, description }: { kicker: string; title: string; description: string }) {
  return <section className="page-heading"><div className="section-kicker">{kicker}</div><h1>{title}</h1><p>{description}</p></section>
}

export default App
