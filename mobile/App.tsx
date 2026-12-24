import { useCallback, useEffect, useState } from 'react'
import { Alert, Pressable, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native'

// 10.0.2.2 is the host computer as seen from the Android emulator
const API = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8000'
const NEXT: Record<string, string[]> = { assigned: ['picked_up'], picked_up: ['in_transit'], in_transit: ['delivered', 'failed'] }
const KINDS = ['traffic', 'breakdown', 'customer_unavailable', 'damage']
type Delivery = { id: number; customer: string; address: string; status: string }
const nice = (s: string) => s.replace('_', ' ')

async function api(path: string, token: string, method = 'GET', body?: object) {
  const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) })
  const j = await r.json()
  if (!r.ok) throw new Error(typeof j.detail === 'string' ? j.detail : 'Check your input (notes need 3+ characters)')
  return j
}
const Button = ({ title, onPress }: { title: string; onPress: () => void }) =>
  <Pressable style={s.button} onPress={onPress}><Text style={s.text}>{title}</Text></Pressable>

export default function App() {
  const [token, setToken] = useState('')
  const [email, setEmail] = useState('asha@fleet.demo')
  const [password, setPassword] = useState('')
  const [jobs, setJobs] = useState<Delivery[]>([])
  const [reporting, setReporting] = useState<number>()
  const [note, setNote] = useState('')
  const fail = (e: Error) => Alert.alert('FleetPulse', e.message)
  const load = useCallback(() => api('/deliveries', token).then(setJobs), [token])
  useEffect(() => {
    if (!token) return
    load().catch(fail)
    const t = setInterval(() => load().catch(() => {}), 5000)
    return () => clearInterval(t)
  }, [token, load])
  const login = () => api('/login', '', 'POST', { email, password })
    .then(j => { if (j.role !== 'driver') throw new Error('Admins use the web dashboard'); setToken(j.token) }).catch(fail)

  return <SafeAreaView style={s.screen}><ScrollView contentContainerStyle={s.pad}>
    <Text style={s.title}>FleetPulse Driver</Text>
    {!token ? <>
      <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" placeholder="Email" />
      <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" />
      <Button title="Sign in" onPress={login} />
    </> : <>
      <Button title="Sign out" onPress={() => { setToken(''); setJobs([]); setPassword('') }} />
      {jobs.map(d => <View key={d.id} style={s.card}>
        <Text style={s.text}>#{d.id} {d.customer}</Text><Text style={s.dim}>{d.address} · {nice(d.status)}</Text>
        {NEXT[d.status]?.map(n => <Button key={n} title={`Mark ${nice(n)}`} onPress={() => api(`/deliveries/${d.id}`, token, 'PATCH', { status: n }).then(load).catch(fail)} />)}
        <Button title={reporting === d.id ? 'Cancel report' : 'Report incident'} onPress={() => { setReporting(reporting === d.id ? undefined : d.id); setNote('') }} />
        {reporting === d.id && <>
          <TextInput style={s.input} value={note} onChangeText={setNote} placeholder="What happened?" maxLength={300} />
          {KINDS.map(kind => <Button key={kind} title={`Send: ${nice(kind)}`} onPress={() => api(`/deliveries/${d.id}/incidents`, token, 'POST', { kind, note }).then(() => { setReporting(undefined); Alert.alert('Sent', 'Incident reported') }).catch(fail)} />)}
        </>}
      </View>)}
    </>}
  </ScrollView></SafeAreaView>
}
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0b1220', paddingTop: StatusBar.currentHeight }, pad: { padding: 16, gap: 10 },
  title: { color: '#fff', fontSize: 24, fontWeight: '700' }, text: { color: '#fff', fontWeight: '600' }, dim: { color: '#93a4c0' },
  card: { backgroundColor: '#131c2e', borderRadius: 14, padding: 14, gap: 8 },
  input: { backgroundColor: '#fff', borderRadius: 8, padding: 12 },
  button: { backgroundColor: '#2563eb', borderRadius: 8, padding: 11, alignItems: 'center' },
})
