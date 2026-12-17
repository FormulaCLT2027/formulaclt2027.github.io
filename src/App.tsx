import { useState } from 'react'
import {
  Activity, ArrowUpRight, CalendarDays, ChevronDown, Flag,
  Gauge, Menu, Shield, Trophy, Users, X, Zap
} from 'lucide-react'

type Driver = { pos: number; name: string; team: string; points: number; wins: number; number: string; color: string }

const initialDrivers: Driver[] = [
  { pos: 1, name: 'Piloto a definir', team: 'Equipe a definir', points: 0, wins: 0, number: '01', color: '#e12b36' },
  { pos: 2, name: 'Piloto a definir', team: 'Equipe a definir', points: 0, wins: 0, number: '07', color: '#377bd6' },
  { pos: 3, name: 'Piloto a definir', team: 'Equipe a definir', points: 0, wins: 0, number: '16', color: '#e6b83f' },
  { pos: 4, name: 'Piloto a definir', team: 'Equipe a definir', points: 0, wins: 0, number: '22', color: '#35a88a' },
  { pos: 5, name: 'Piloto a definir', team: 'Equipe a definir', points: 0, wins: 0, number: '33', color: '#8b65c9' },
]

const rounds = Array.from({ length: 12 }, (_, i) => ({
  number: String(i + 1).padStart(2, '0'),
  name: `Etapa ${String(i + 1).padStart(2, '0')}`,
  status: i === 0 ? 'PRÓXIMA' : 'A DEFINIR',
}))

function App() {
  const [active, setActive] = useState('Visão geral')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [drivers] = useState(initialDrivers)
  const nav = [
    { label: 'Visão geral', icon: Gauge },
    { label: 'Classificação', icon: Trophy },
    { label: 'Pilotos & equipes', icon: Users },
    { label: 'Calendário', icon: CalendarDays },
  ]

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Flag size={23} strokeWidth={2.5} /></div>
          <div><div className="brand-name">FÓRMULA <span>CLT</span></div><div className="brand-season">TEMPORADA 2027</div></div>
          <button className="mobile-close" onClick={() => setMobileOpen(false)} aria-label="Fechar menu"><X /></button>
        </div>
        <div className="season-pill"><span className="live-dot" /> CAMPEONATO 2027 <ChevronDown size={14} /></div>
        <div className="nav-caption">CAMPEONATO</div>
        <nav>
          {nav.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-link ${active === label ? 'active' : ''}`} onClick={() => { setActive(label); setMobileOpen(false) }}>
              <Icon size={18} /><span>{label}</span>{label === 'Classificação' && <span className="nav-tag">2027</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="admin-card"><div className="admin-icon"><Shield size={17} /></div><div><strong>Área administrativa</strong><span>Acesso restrito</span></div><ArrowUpRight size={15} /></div>
          <div className="sidebar-footer"><span className="footer-square" /> FÓRMULA CLT <span>© 2027</span></div>
        </div>
      </aside>

      {mobileOpen && <button className="backdrop" onClick={() => setMobileOpen(false)} aria-label="Fechar menu" />}
      <main className="main">
        <header className="topbar">
          <button className="mobile-menu" onClick={() => setMobileOpen(true)} aria-label="Abrir menu"><Menu /></button>
          <div className="breadcrumb">CAMPEONATO <span>/</span> <b>{active.toUpperCase()}</b></div>
          <div className="topbar-right"><span className="season-label">TEMPORADA 2027</span><div className="avatar">CLT</div></div>
        </header>

        <div className="content">
          <section className="hero">
            <div className="hero-copy">
              <div className="eyebrow"><span /> A TEMPORADA COMEÇA AQUI</div>
              <h1>ONDE A<br /><em>DISPUTA</em> ACONTECE.</h1>
              <p>Velocidade, estratégia e rivalidade. Acompanhe tudo sobre a temporada 2027 da Fórmula CLT.</p>
              <div className="hero-actions"><button onClick={() => setActive('Classificação')} className="primary-btn">VER CLASSIFICAÇÃO <ArrowUpRight size={16} /></button><button className="text-btn" onClick={() => setActive('Calendário')}>CALENDÁRIO <span>↗</span></button></div>
            </div>
            <div className="hero-visual">
              <div className="hero-number">27</div>
              <div className="speed-line line-one" /><div className="speed-line line-two" /><div className="speed-line line-three" />
              <div className="orbit orbit-one" /><div className="orbit orbit-two" />
              <div className="hero-chip"><Zap size={14} fill="currentColor" /> FULL THROTTLE</div>
              <div className="hero-caption">FORMULA CLT <span>•</span> 2027</div>
            </div>
            <div className="hero-stamp">F<br />CLT</div>
          </section>

          <section className="section-heading">
            <div><div className="section-kicker">CENTRAL DA TEMPORADA</div><h2>PAINEL DO CAMPEONATO</h2></div>
            <div className="updated"><span /> TEMPORADA EM PREPARAÇÃO</div>
          </section>

          <section className="stats-grid">
            <article className="stat-card"><div className="stat-top"><span>PILOTOS INSCRITOS</span><Users size={17} /></div><div className="stat-value">—<small> /  pilotos</small></div><div className="stat-foot">Inscrições serão atualizadas aqui</div></article>
            <article className="stat-card"><div className="stat-top"><span>ETAPAS NO CALENDÁRIO</span><CalendarDays size={17} /></div><div className="stat-value">12<small> etapas</small></div><div className="stat-foot">Temporada 2027</div></article>
            <article className="stat-card"><div className="stat-top"><span>LÍDER DO CAMPEONATO</span><Trophy size={17} /></div><div className="stat-value stat-name">A definir</div><div className="stat-foot">Aguardando primeira corrida</div></article>
            <article className="stat-card"><div className="stat-top"><span>PRÓXIMA ETAPA</span><Flag size={17} /></div><div className="stat-value">01<small> / 12</small></div><div className="stat-foot">Data e local a definir</div></article>
          </section>

          <section className="dashboard-grid">
            <article className="panel standings-panel">
              <div className="panel-header"><div><div className="section-kicker">DISPUTA PELO TÍTULO</div><h3>CLASSIFICAÇÃO <span>DE PILOTOS</span></h3></div><button className="view-all" onClick={() => setActive('Classificação')}>VER GERAL <ArrowUpRight size={15} /></button></div>
              <div className="table-wrap"><table><thead><tr><th>POS.</th><th>PILOTO</th><th>EQUIPE</th><th>VITÓRIAS</th><th className="points-head">PTS.</th></tr></thead><tbody>{drivers.slice(0, 5).map(d => <tr key={d.number}><td><span className={d.pos === 1 ? 'position first' : 'position'}>{String(d.pos).padStart(2, '0')}</span></td><td><div className="driver-cell"><span className="driver-stripe" style={{ background: d.color }} />{d.name}</div></td><td className="muted-cell">{d.team}</td><td className="muted-cell">{d.wins}</td><td className="points-cell">{d.points}</td></tr>)}</tbody></table></div>
              <div className="panel-note"><Activity size={14} /> A classificação será atualizada após cada etapa.</div>
            </article>
            <article className="panel next-panel">
              <div className="panel-header"><div><div className="section-kicker">AGENDA DE CORRIDA</div><h3>PRÓXIMA <span>ETAPA</span></h3></div><div className="round-badge">01 / 12</div></div>
              <div className="next-race-art"><div className="race-watermark">01</div><div className="race-flag"><Flag size={28} /></div><div className="race-status">EM PREPARAÇÃO</div><h4>LOCAL A DEFINIR</h4><p>Data da corrida será anunciada em breve.</p></div>
              <div className="race-bottom"><span><CalendarDays size={15} /> DATA A DEFINIR</span><button onClick={() => setActive('Calendário')}>CALENDÁRIO <ArrowUpRight size={14} /></button></div>
            </article>
          </section>

          <section className="panel calendar-panel">
            <div className="panel-header"><div><div className="section-kicker">ROAD TO THE TITLE</div><h3>CALENDÁRIO <span>2027</span></h3></div><button className="view-all" onClick={() => setActive('Calendário')}>TODAS AS ETAPAS <ArrowUpRight size={15} /></button></div>
            <div className="rounds-grid">{rounds.slice(0, 6).map((r, i) => <div className={`round-card ${i === 0 ? 'round-next' : ''}`} key={r.number}><div className="round-top"><span>ETAPA {r.number}</span>{i === 0 && <span className="round-dot" />}</div><strong>{r.status}</strong><div className="round-bottom"><span>LOCAL A DEFINIR</span><span>{r.number} / 12</span></div></div>)}</div>
          </section>
          <footer><span>FÓRMULA CLT 2027</span><span>FEITO PARA QUEM VIVE A CORRIDA. <b>●</b></span></footer>
        </div>
      </main>
    </div>
  )
}

export default App