import { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, PanResponder, TextInput, FlatList, ScrollView, Modal, KeyboardAvoidingView, StyleSheet, Platform } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useKeepAwake } from 'expo-keep-awake';
import { Image } from 'expo-image';
import Svg, { Path } from 'react-native-svg';
import * as ImagePicker from 'expo-image-picker';
import { File, Paths } from 'expo-file-system';

const C = { tapete: '#000000', borde: '#000000', oro: '#8EC9EC', papel: '#C4E4F6' }; // negro y azules suaves
const WEB = Platform.OS === 'web';
// En web se respeta el User-Agent del navegador
const HEADERS = WEB ? { Accept: 'application/json' } : { 'User-Agent': 'Tokenator/1.0', Accept: 'application/json' };

// Ajustes para Safari: sin menús al mantener pulsado e icono de pantalla de inicio
if (WEB && typeof document !== 'undefined') {
  const extra = document.createElement('div');
  extra.innerHTML = '<style>*{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}input,textarea{-webkit-user-select:text;user-select:text}img{pointer-events:none}</style>'
    + '<link rel="apple-touch-icon" href="apple-touch-icon.png"><meta name="apple-mobile-web-app-capable" content="yes">';
  document.head.append(...extra.childNodes);
}

// En web la foto se reduce y se guarda como texto para que quepa en el navegador
function reducir(uri) {
  return new Promise((ok, mal) => {
    const img = new window.Image();
    img.onload = () => {
      const k = Math.min(1, 500 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = img.width * k;
      c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      ok(c.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => mal(new Error('Formato de imagen no válido'));
    img.src = uri;
  });
}
const RATIO = 1.4; // alto / ancho de una carta
const EXTRA = 34;  // alto de los botones bajo cada carta
const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2);

// Elige columnas y ancho de carta para que quepan TODAS sin scroll
function rejilla(n, w, h) {
  let mejor = { cols: 1, ancho: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const filas = Math.ceil(n / cols);
    const ancho = Math.floor(Math.min(w / cols - 8, (h / filas - 8 - EXTRA) / RATIO, 220));
    if (ancho > mejor.ancho) mejor = { cols, ancho };
  }
  return mejor;
}

// Imagen de carta: manda cabeceras propias y, si falla, muestra nombre y error
function Carta({ uri, nombre, style }) {
  const [error, setError] = useState('');
  if (!uri || error) {
    return (
      <View style={[style, { backgroundColor: C.papel, padding: 4, justifyContent: 'center' }]}>
        <Text style={{ color: C.borde, fontSize: 11, textAlign: 'center' }}>
          {nombre}{'\n'}{error || 'Sin imagen'}
        </Text>
      </View>
    );
  }
  return (
    <Image
      source={WEB ? { uri } : { uri, headers: { 'User-Agent': HEADERS['User-Agent'], Accept: 'image/*' } }}
      style={style}
      onError={e => setError(String(e.error))}
    />
  );
}

// Colores de Magic para los tokens propios
const COLORES = { Blanco: '#F6F0D8', Azul: '#A9D4EF', Negro: '#B9B2AE', Rojo: '#F2A78E', Verde: '#A6D3AC', Oro: '#E8CB6E', Incoloro: '#D3D6D9' };

// Dibujo guardado como trazos sobre un lienzo lógico de 300x200
const Trazos = ({ trazos }) => (
  <Svg width="100%" height="100%" viewBox="0 0 300 420">
    {trazos.map((t, i) => (
      <Path key={i} d={t.d} stroke={t.c} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
    ))}
  </Svg>
);

const LAPICES = ['#000000', '#FFFFFF', '#C62828', '#1565C0', '#2E7D32', '#F9A825'];

// Pad digital para dibujar con el dedo
function Pizarra({ trazos, onCambio, onDibujando, fondo, foto }) {
  const [lapiz, setLapiz] = useState(LAPICES[0]);
  const ref = useRef({});
  ref.current.lapiz = lapiz;
  ref.current.onCambio = onCambio;
  ref.current.onDibujando = onDibujando;

  const [pan] = useState(() => {
    const punto = e => {
      const k = 300 / (ref.current.ancho || 300);
      return `${Math.round(e.nativeEvent.locationX * k)} ${Math.round(e.nativeEvent.locationY * k)}`;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => {
        ref.current.onDibujando(true); // bloquea el scroll mientras dibujas
        const p = punto(e);
        const trazo = { d: `M${p} L${p}`, c: ref.current.lapiz };
        ref.current.onCambio(t => [...t, trazo]);
      },
      onPanResponderMove: e => {
        const p = punto(e);
        ref.current.onCambio(t => t.length
          ? [...t.slice(0, -1), { ...t[t.length - 1], d: `${t[t.length - 1].d} L${p}` }]
          : t);
      },
      onPanResponderRelease: () => ref.current.onDibujando(false),
      onPanResponderTerminate: () => ref.current.onDibujando(false),
    });
  });

  return (
    <View style={{ gap: 8 }}>
      <Text style={s.aviso}>Dibuja tu token (opcional)</Text>
      <View {...pan.panHandlers} onLayout={e => { ref.current.ancho = e.nativeEvent.layout.width; }}
        style={{ width: '85%', alignSelf: 'center', aspectRatio: 1 / RATIO, backgroundColor: fondo, borderRadius: 8, overflow: 'hidden', ...(WEB && { touchAction: 'none' }) }}>
        <View style={{ flex: 1 }} pointerEvents="none">
          {!!foto && <Image source={{ uri: foto }} style={StyleSheet.absoluteFill} contentFit="cover" />}
          <Trazos trazos={trazos} />
        </View>
      </View>
      <View style={s.colores}>
        {LAPICES.map(c => (
          <Pressable key={c} onPress={() => setLapiz(c)}
            style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c, borderWidth: 4, borderColor: lapiz === c ? C.oro : '#777' }} />
        ))}
        <Boton texto="Deshacer" onPress={() => onCambio(t => t.slice(0, -1))} />
        <Boton texto="Borrar dibujo" onPress={() => onCambio(() => [])} />
      </View>
    </View>
  );
}

// Token creado por el usuario: se dibuja en vez de cargar imagen
function Propio({ t, style }) {
  const [w, setW] = useState(0);
  const f = Math.max(7, w * 0.085);
  const caja = { backgroundColor: COLORES[t.color], borderWidth: 1, borderColor: '#000', borderRadius: 5, paddingHorizontal: 4, paddingVertical: 2 };
  const letra = { color: '#000', fontSize: f, textAlign: 'center' };
  return (
    <View onLayout={e => setW(e.nativeEvent.layout.width)}
      style={[{ backgroundColor: COLORES[t.color], borderRadius: 8, overflow: 'hidden' }, style]}>
      {/* Foto y dibujo llenan toda la carta */}
      {!!t.foto && <Image source={{ uri: t.foto }} style={StyleSheet.absoluteFill} contentFit="cover" />}
      <View style={StyleSheet.absoluteFill}>
        <Trazos trazos={t.dibujo ?? []} />
      </View>
      <View style={{ flex: 1, padding: 4, justifyContent: 'space-between', borderWidth: 3, borderColor: '#000', borderRadius: 8 }}>
        <View style={[caja, { paddingRight: f * 2 }]}>
          <Text numberOfLines={2} style={[letra, { fontWeight: '800' }]}>{t.nombre}</Text>
        </View>
        <View style={{ gap: 2 }}>
          {!!t.texto && (
            <View style={caja}>
              <Text numberOfLines={4} style={[letra, { fontSize: f * 0.85 }]}>{t.texto}</Text>
            </View>
          )}
          {!!t.pt && (
            <View style={[caja, { alignSelf: 'flex-end' }]}>
              <Text style={[letra, { fontWeight: '800', fontSize: f * 1.3 }]}>{t.pt}</Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

function Creador({ visible, onCerrar, onAdd }) {
  const vacio = { nombre: '', pt: '', texto: '', color: 'Incoloro', dibujo: [], foto: '' };
  const [form, setForm] = useState(vacio);
  const [propios, setPropios] = useState([]);
  const [dibujando, setDibujando] = useState(false);
  const [dialogo, setDialogo] = useState(null);

  useEffect(() => {
    AsyncStorage.getItem('propios').then(v => v && setPropios(JSON.parse(v))).catch(() => {});
  }, []);
  const guardar = lista => {
    setPropios(lista);
    AsyncStorage.setItem('propios', JSON.stringify(lista)).catch(() => {});
  };

  // Copia la foto a la carpeta de la app para que no se pierda con la caché
  const elegirFoto = async () => {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsEditing: true, aspect: [5, 7], quality: 0.7,
      });
      if (r.canceled) return;
      const uri = r.assets[0].uri;
      if (WEB) {
        const foto = await reducir(uri);
        return setForm(x => ({ ...x, foto }));
      }
      const destino = new File(Paths.document, `${nuevoId()}.${uri.split('.').pop()}`);
      await new File(uri).copy(destino);
      setForm(x => ({ ...x, foto: destino.uri }));
    } catch (e) {
      setDialogo({ titulo: 'No se pudo cargar la foto', texto: String(e.message ?? e) });
    }
  };

  const crear = () => {
    if (!form.nombre.trim()) return setDialogo({ titulo: 'Ponle un nombre al token' });
    const token = { ...form, id: nuevoId(), custom: true };
    guardar([token, ...propios]);
    onAdd(token);
    setForm(vacio);
    onCerrar();
  };

  const campo = (clave, placeholder, extra) => (
    <TextInput style={[s.input, s.campo]} placeholder={placeholder} placeholderTextColor="#777"
      value={form[clave]} onChangeText={v => setForm(x => ({ ...x, [clave]: v }))} {...extra} />
  );

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCerrar}>
      <SafeAreaProvider>
        <SafeAreaView style={s.pantalla}>
          <ScrollView contentContainerStyle={{ padding: 10, gap: 10 }} keyboardShouldPersistTaps="handled" scrollEnabled={!dibujando}>
            <Boton texto="Cerrar" onPress={onCerrar} />
            {campo('nombre', 'Nombre')}
            {campo('pt', 'Fuerza/resistencia, ej. 3/3 (opcional)')}
            {campo('texto', 'Habilidades (opcional)', { multiline: true })}
            <View style={s.colores}>
              {Object.keys(COLORES).map(c => (
                <Boton key={c} texto={c} onPress={() => setForm(x => ({ ...x, color: c }))}
                  estilo={{ backgroundColor: COLORES[c], borderWidth: 3, borderColor: form.color === c ? C.oro : COLORES[c] }} />
              ))}
            </View>
            <View style={s.colores}>
              <Boton texto={form.foto ? 'Cambiar foto' : 'Elegir foto de la galería'} onPress={elegirFoto} />
              {!!form.foto && <Boton texto="Quitar foto" onPress={() => setForm(x => ({ ...x, foto: '' }))} />}
            </View>
            <Pizarra foto={form.foto} trazos={form.dibujo} fondo={COLORES[form.color]} onDibujando={setDibujando}
              onCambio={fn => setForm(x => ({ ...x, dibujo: fn(x.dibujo) }))} />
            <Boton texto="Crear y poner en mesa" estilo={s.principal} onPress={crear} />
            {propios.length > 0 && <Text style={s.aviso}>Guardados: toca para añadir, mantén pulsado para borrar</Text>}
            <View style={s.colores}>
              {propios.map(t => (
                <Pressable key={t.id}
                  onPress={() => { onAdd(t); onCerrar(); }}
                  onLongPress={() => setDialogo({
                    titulo: `¿Borrar ${t.nombre}?`,
                    boton: 'Borrar',
                    accion: () => guardar(propios.filter(p => p.id !== t.id)),
                  })}>
                  <Propio t={t} style={{ width: 100, height: 100 * RATIO }} />
                </Pressable>
              ))}
            </View>
          </ScrollView>
          <Dialogo datos={dialogo} onCerrar={() => setDialogo(null)} />
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

// Recuadro del contador: 1 toque suma uno más, 2 toques restan uno
function Contador({ valor, onSumar, onRestar }) {
  const espera = useRef(null);
  const tocar = () => {
    if (espera.current) {
      clearTimeout(espera.current);
      espera.current = null;
      onRestar();
      return;
    }
    espera.current = setTimeout(() => { espera.current = null; onSumar(); }, 300);
  };
  const n = valor > 0 ? `+${valor}` : `${valor}`;
  return (
    <Pressable onPress={tocar} hitSlop={10} style={s.cajaContador}>
      <Text style={s.textoContador}>{n}/{n}</Text>
    </Pressable>
  );
}

// Pop up con el diseño de la app (sustituye a Alert)
function Dialogo({ datos, onCerrar }) {
  return (
    <Modal visible={!!datos} transparent animationType="fade" onRequestClose={onCerrar}>
      <View style={s.fondoMenu}>
        <View style={s.menu}>
          <Text style={[s.titulo, { flex: 0, textAlign: 'center' }]}>{datos?.titulo}</Text>
          {!!datos?.texto && <Text style={[s.aviso, { textAlign: 'center' }]}>{datos.texto}</Text>}
          {datos?.accion && (
            <Boton texto={datos.boton} estilo={{ backgroundColor: C.oro }} onPress={() => { datos.accion(); onCerrar(); }} />
          )}
          <Boton texto={datos?.accion ? 'Cancelar' : 'Vale'} onPress={onCerrar} />
        </View>
      </View>
    </Modal>
  );
}

function Boton({ texto, onPress, estilo }) {
  return (
    <Pressable onPress={onPress} style={[s.boton, estilo]} hitSlop={4}>
      <Text style={s.botonTexto} numberOfLines={1} adjustsFontSizeToFit>{texto}</Text>
    </Pressable>
  );
}

function Buscador({ visible, onCerrar, onAdd }) {
  const [texto, setTexto] = useState('');
  const [cartas, setCartas] = useState([]);
  const [siguiente, setSiguiente] = useState(null);
  const [estado, setEstado] = useState('');
  const [aviso, setAviso] = useState('');

  async function cargar(url, anadir, signal) {
    try {
      setEstado('Cargando…');
      const r = await fetch(url, { headers: HEADERS, signal });
      const j = await r.json();
      if (r.status === 404) { setCartas([]); setSiguiente(null); setEstado('No hay tokens con ese nombre'); return; }
      if (!r.ok) throw new Error();
      const nuevas = j.data.map(c => ({
        id: c.id,
        nombre: c.name,
        img: c.image_uris?.normal ?? c.card_faces?.[0]?.image_uris?.normal,
        pt: c.power ? `${c.power}/${c.toughness}` : '',
      }));
      setCartas(prev => (anadir ? [...prev, ...nuevas] : nuevas));
      setSiguiente(j.has_more ? j.next_page : null);
      setEstado('');
    } catch (e) {
      if (e.name !== 'AbortError') setEstado('Sin conexión con Scryfall. Cambia el texto para reintentar');
    }
  }

  useEffect(() => {
    if (!visible) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      const q = encodeURIComponent(`is:token ${texto}`.trim());
      cargar(`https://api.scryfall.com/cards/search?q=${q}&include_extras=true&order=name`, false, ctrl.signal);
    }, 500);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [texto, visible]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCerrar}>
      <SafeAreaProvider>
        <SafeAreaView style={s.pantalla}>
          <View style={s.barra}>
            <TextInput style={s.input} value={texto} onChangeText={setTexto}
              placeholder="Nombre en inglés (goblin, treasure…)" placeholderTextColor="#777" autoCorrect={false} />
            <Boton texto="Cerrar" onPress={onCerrar} />
          </View>
          <Text style={s.aviso}>{estado || aviso || 'Toca un token para ponerlo en la mesa'}</Text>
          <FlatList
            data={cartas}
            numColumns={3}
            keyExtractor={c => c.id}
            onEndReachedThreshold={0.6}
            onEndReached={() => {
              if (siguiente && !estado) { setSiguiente(null); cargar(siguiente, true); }
            }}
            renderItem={({ item }) => (
              <Pressable style={s.resultado} onPress={() => { onAdd(item); setAviso(`Añadido: ${item.nombre}`); }}>
                <Carta uri={item.img} nombre={item.nombre} style={s.resultadoImg} />
              </Pressable>
            )}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

function Mesa() {
  useKeepAwake();
  const [mesa, setMesa] = useState([]);
  const [lista, setLista] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [creando, setCreando] = useState(false);
  const [dialogo, setDialogo] = useState(null);
  const [area, setArea] = useState({ width: 0, height: 0 });

  useEffect(() => {
    AsyncStorage.getItem('mesa')
      .then(v => v && setMesa(JSON.parse(v)))
      .catch(() => {})
      .finally(() => setLista(true));
  }, []);
  useEffect(() => {
    if (lista) AsyncStorage.setItem('mesa', JSON.stringify(mesa)).catch(() => {});
  }, [mesa, lista]);

  const cambiar = (uid, fn) => setMesa(m => m.map(t => (t.uid === uid ? fn(t) : t)).filter(t => t.cant > 0));

  // Si ya hay una pila igual, enderezada y sin contadores, suma 1
  const add = carta => setMesa(m => {
    const i = m.findIndex(t => t.id === carta.id && !t.girado && !t.contadores);
    if (i >= 0) return m.map((t, k) => (k === i ? { ...t, cant: t.cant + 1 } : t));
    return [...m, { ...carta, uid: nuevoId(), cant: 1, girado: false, contadores: 0 }];
  });

  const separar = uid => setMesa(m => m.flatMap(t =>
    t.uid === uid && t.cant > 1
      ? [{ ...t, cant: t.cant - 1 }, { ...t, uid: nuevoId(), cant: 1 }]
      : [t]
  ));

  // Menú al mantener pulsada una carta
  const [sel, setSel] = useState(null);
  const [cantidad, setCantidad] = useState('');
  const menu = t => { setSel(t); setCantidad(String(t.cant)); };
  const accion = fn => { fn(sel.uid); setSel(null); };
  const ponerCantidad = () => accion(uid => {
    const n = parseInt(cantidad, 10);
    if (!Number.isNaN(n)) cambiar(uid, x => ({ ...x, cant: n }));
  });

  const { cols, ancho } = rejilla(mesa.length, area.width, area.height);
  const filas = [];
  for (let i = 0; i < mesa.length; i += cols) filas.push(mesa.slice(i, i + cols));
  const total = mesa.reduce((a, t) => a + t.cant, 0);

  return (
    <SafeAreaView style={s.pantalla}>
      <View style={s.barra}>
        <View style={s.marca}>
          <Image source={require('./assets/logo.png')} style={s.logo} contentFit="contain" />
          <Text style={s.cuenta}>{total} tokens</Text>
        </View>
        <Boton texto="Enderezar" onPress={() => setMesa(m => m.map(t => ({ ...t, girado: false })))} />
        <Boton texto="Vaciar" onPress={() => setDialogo({
          titulo: '¿Vaciar la mesa?', boton: 'Vaciar', accion: () => setMesa([]),
        })} />
      </View>

      <View style={s.tapete} onLayout={e => {
        // Se descuenta el borde y un pequeño margen para que ninguna carta se salga
        const { width, height } = e.nativeEvent.layout;
        setArea({ width: width - 12, height: height - 12 });
      }}>
        {mesa.length === 0 && <Text style={s.vacio}>La mesa está vacía. Pulsa “Añadir token”.</Text>}
        {ancho > 0 && filas.map((fila, f) => (
          <View key={f} style={s.fila}>
          {fila.map(t => (
          <View key={t.uid} style={{ width: ancho, height: ancho * RATIO + EXTRA, margin: 4 }}>
            <Pressable
              onPress={() => cambiar(t.uid, x => ({ ...x, girado: !x.girado }))}
              onLongPress={() => menu(t)}>
              {t.custom
                ? <Propio t={t} style={[
                { width: ancho, height: ancho * RATIO, borderRadius: ancho * 0.05 },
                // Girado: se rota y encoge para no salirse de su hueco
                t.girado && { transform: [{ rotate: '90deg' }, { scale: 1 / RATIO }], opacity: 0.75 },
              ]} />
                : <Carta uri={t.img} nombre={t.nombre} style={[
                  { width: ancho, height: ancho * RATIO, borderRadius: ancho * 0.05 },
                  // Girado: se rota y encoge para no salirse de su hueco
                  t.girado && { transform: [{ rotate: '90deg' }, { scale: 1 / RATIO }], opacity: 0.75 },
                ]} />}
              <Text style={s.insignia}>×{t.cant}</Text>
              {t.contadores !== 0 && (
                <Contador valor={t.contadores}
                  onSumar={() => cambiar(t.uid, x => ({ ...x, contadores: x.contadores + Math.sign(x.contadores) }))}
                  onRestar={() => cambiar(t.uid, x => ({ ...x, contadores: x.contadores - Math.sign(x.contadores) }))} />
              )}
            </Pressable>
            <View style={s.controles}>
              <Boton texto="−" estilo={s.mini} onPress={() => cambiar(t.uid, x => ({ ...x, cant: x.cant - 1 }))} />
              <Boton texto="+" estilo={s.mini} onPress={() => cambiar(t.uid, x => ({ ...x, cant: x.cant + 1 }))} />
              <Boton texto="x2" estilo={[s.mini, { backgroundColor: C.oro }]} onPress={() => cambiar(t.uid, x => ({ ...x, cant: x.cant * 2 }))} />
            </View>
          </View>
          ))}
          </View>
        ))}
      </View>

      <Modal visible={!!sel} transparent animationType="fade" onRequestClose={() => setSel(null)}>
        <KeyboardAvoidingView behavior="padding" style={s.fondoMenu}>
          <View style={s.menu}>
            <Text style={[s.titulo, { flex: 0 }]} numberOfLines={1}>{sel?.nombre}</Text>
            <Text style={s.aviso}>Cantidad (0 para quitarlo)</Text>
            <TextInput style={[s.input, s.campo]} value={cantidad} onChangeText={v => setCantidad(v.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad" maxLength={5} autoFocus selectTextOnFocus onSubmitEditing={ponerCantidad} />
            <Boton texto="Poner cantidad" estilo={{ backgroundColor: C.oro }} onPress={ponerCantidad} />
            <Boton texto="Contador +1/+1" onPress={() => accion(uid => cambiar(uid, x => ({ ...x, contadores: x.contadores + 1 })))} />
            <Boton texto="Contador −1/−1" onPress={() => accion(uid => cambiar(uid, x => ({ ...x, contadores: x.contadores - 1 })))} />
            <Boton texto="Separar uno" onPress={() => accion(separar)} />
            <Boton texto="Cancelar" onPress={() => setSel(null)} />
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Dialogo datos={dialogo} onCerrar={() => setDialogo(null)} />
      <View style={s.abajo}>
        <Boton texto="Añadir token" estilo={[s.principal, s.mitad]} onPress={() => setAbierto(true)} />
        <Boton texto="Crear token" estilo={[s.principal, s.mitad]} onPress={() => setCreando(true)} />
      </View>
      <Buscador visible={abierto} onCerrar={() => setAbierto(false)} onAdd={add} />
      <Creador visible={creando} onCerrar={() => setCreando(false)} onAdd={add} />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Mesa />
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: C.borde },
  barra: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8 },
  titulo: { flex: 1, color: C.oro, fontSize: 24, fontWeight: '800' },
  fila: { flexDirection: 'row' },
  tapete: { flex: 1, justifyContent: 'center', alignItems: 'center',
    backgroundColor: C.tapete, marginHorizontal: 6, borderRadius: 16, overflow: 'hidden' },
  vacio: { color: C.papel, padding: 24, textAlign: 'center' },
  boton: { backgroundColor: C.papel, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center' },
  botonTexto: { color: C.borde, fontWeight: '700' },
  marca: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 88, height: 46 },
  cuenta: { flex: 1, color: C.papel, fontWeight: '700' },
  abajo: { flexDirection: 'row', gap: 8, paddingHorizontal: 8 },
  mitad: { flex: 1, marginHorizontal: 0, justifyContent: 'center' },
  principal: { backgroundColor: C.oro, margin: 8, paddingVertical: 14 },
  controles: { flexDirection: 'row', gap: 4, marginTop: 4, height: EXTRA - 4 },
  mini: { flex: 1, paddingHorizontal: 0, paddingVertical: 0, justifyContent: 'center' },
  insignia: { position: 'absolute', top: 4, right: 4, backgroundColor: C.oro, color: C.borde,
    fontWeight: '800', paddingHorizontal: 6, borderRadius: 8, overflow: 'hidden' },
  cajaContador: { position: 'absolute', left: 4, top: '42%', backgroundColor: C.papel, borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: C.borde },
  textoContador: { color: C.borde, fontWeight: '800' },
  input: { flex: 1, backgroundColor: '#EEF7FC', color: C.borde, borderRadius: 8, padding: 10 },
  campo: { flex: 0 },
  fondoMenu: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.7)' },
  menu: { backgroundColor: C.borde, borderRadius: 16, padding: 14, gap: 8, borderWidth: 1, borderColor: C.oro },
  colores: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  aviso: { color: C.papel, paddingHorizontal: 10, paddingBottom: 6 },
  resultado: { width: '33.33%', padding: 4 },
  resultadoImg: { width: '100%', aspectRatio: 1 / RATIO, borderRadius: 6 },
});
