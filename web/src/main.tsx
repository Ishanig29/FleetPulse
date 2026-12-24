import { FormEvent, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CircleMarker, MapContainer, TileLayer, Tooltip } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import './style.css'
import { label, onTimeRisk } from './stats'

const API = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
type Delivery = { id: number; customer: string; address: string; driver: string; status: string; risk: number | null }
type Board = { deliveries: Delivery[]; vehicles: { name: string; lat: number; lng: number }[]; incidents: { id: number; delivery_id: number; kind: string; note: string }[]; counts: Record<string, number>; high_risk: number }

function Login({ onToken }: { onToken: (t: string) => void }) {
  const [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      const r = await fetch(`${API}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) })
      const j = await r.json()
      if (!r.ok) return setError('Wrong email or password')
      if (j.role !== 'admin') return setError('Drivers use the mobile app')
      onToken(j.token)
    } catch { setError('Cannot reach the server') }
  }
  return <form className="card login" onSubmit={submit}><h1>FleetPulse</h1>
    <input name="email" defaultValue="admin@fleet.demo" aria-label="Email" />
    <input name="password" type="password" placeholder="Password" aria-label="Password" />
    <button>Sign in</button><p role="alert">{error}</p></form>
}

function Dashboard({ token, logout }: { token: string; logout: () => void }) {
  const [board, setBoard] = useState<Board>()
  const [error, setError] = useState('')
  useEffect(() => {
    const load = () => fetch(`${API}/dashboard`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => { if (r.status === 401) logout(); if (!r.ok) throw 0; return r.json() })
      .then(b => { setBoard(b); setError('') }).catch(() => setError('Connection lost. Retrying…'))
    load(); const t = setInterval(load, 4000); return () => clearInterval(t)
  }, [token])
  if (!board) return <p className="wrap">{error || 'Loading…'}</p>
  const total = board.deliveries.length
  const kpis = [['Deliveries', total], ['In transit', board.counts.in_transit], ['Delivered', board.counts.delivered], ['High delay risk', board.high_risk]]
  return <main className="wrap">
    <header><h1>FleetPulse</h1><button onClick={logout}>Sign out</button></header>
    <p role="alert">{error}</p>
    <section className="grid">{kpis.map(([k, v]) => <div className="card" key={k}><small>{k}</small><strong>{v}</strong></div>)}</section>
    <section className="two">
      <div className="card"><h2>Vehicle map</h2><small>Simulated, fixed positions. Not live GPS.</small>
        <MapContainer center={[22.72, 75.87]} zoom={12} className="map">
          <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap" />
          {board.vehicles.map(v => <CircleMarker key={v.name} center={[v.lat, v.lng]} radius={9}><Tooltip permanent>{v.name}</Tooltip></CircleMarker>)}
        </MapContainer></div>
      <div className="card"><h2>Status mix</h2>{Object.entries(board.counts).map(([s, n]) => <div key={s}><small>{label(s)}: {n}</small><progress value={n} max={total} /></div>)}
        <h2>Incidents</h2>{board.incidents.length ? board.incidents.map(i => <p key={i.id}><b>#{i.delivery_id} {label(i.kind)}</b> {i.note}</p>) : <small>None reported</small>}</div>
    </section>
    <div className="card scroll"><h2>Deliveries</h2><small>Delay risk comes from a model trained on simulated history.</small>
      <table><thead><tr>{['#', 'Customer', 'Address', 'Driver', 'Status', 'Delay risk'].map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{board.deliveries.map(d => <tr key={d.id}><td>{d.id}</td><td>{d.customer}</td><td>{d.address}</td><td>{d.driver}</td><td><span className={'pill ' + d.status}>{label(d.status)}</span></td><td className={(d.risk ?? 0) >= .5 ? 'high' : ''}>{onTimeRisk(d.risk)}</td></tr>)}</tbody></table></div>
  </main>
}

function App() {
  const [token, setToken] = useState('')
  return token ? <Dashboard token={token} logout={() => setToken('')} /> : <Login onToken={setToken} />
}
createRoot(document.getElementById('root')!).render(<App />)
