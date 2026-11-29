import { useState, useEffect, useRef } from 'react';
import { CHARACTERS } from './characters.js';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const MODEL = 'openrouter/free';

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, val) { localStorage.setItem(key, JSON.stringify(val)); }

export default function App() {
  const [apiKey, setApiKey] = useState(() => load('lc_key', ''));
  const [imgUrl, setImgUrl] = useState(() => load('lc_img', ''));
  const [showSettings, setShowSettings] = useState(!apiKey);
  const [active, setActive] = useState(null);
  const [chats, setChats] = useState(() => load('lc_chats', {}));
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => save('lc_chats', chats), [chats]);
  useEffect(() => save('lc_key', apiKey), [apiKey]);
  useEffect(() => save('lc_img', imgUrl), [imgUrl]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [chats, typing, active]);

  const msgs = active ? (chats[active.id] || []) : [];

  function pushMsg(charId, msg) {
    setChats(prev => ({ ...prev, [charId]: [...(prev[charId] || []), msg] }));
  }

  async function generatePhoto(prompt, char) {
    if (!imgUrl || !imgUrl.includes(':')) return "ERROR: Неверный формат ключа (нужно ID:Токен)";
    const [accountId, token] = imgUrl.split(':');
    
    try {
      const full = `${char.look}. ${prompt}`;
      const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ prompt: full, steps: 4 })
      });
      
      if (!r.ok) {
        const errText = await r.text();
        return "ERROR: " + errText; // Возвращаем текст ошибки
      }
      
      const blob = await r.blob();
      return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(blob);
      });
    } catch (e) { 
      return "ERROR: " + e.message; 
    }
  }

  async function send() {
    const text = input.trim();
    if (!text || !active || typing) return;
    setInput('');
    const char = active;
    pushMsg(char.id, { role: 'user', text });
    setTyping(true);

    const history = [...(chats[char.id] || []), { role: 'user', text }]
      .slice(-20)
      .map(m => ({ role: m.role, content: m.text }));

    try {
      const res = await fetch(OPENROUTER_URL, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': location.origin,
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [{ role: 'system', content: char.prompt }, ...history],
          temperature: 0.9,
        }),
      });
      
      const data = await res.json();
      
      if (!res.ok) {
         pushMsg(char.id, { role: 'assistant', text: `[Ошибка API: ${data.error?.message || res.status}]` });
         setTyping(false);
         return;
      }

      let reply = data.choices?.[0]?.message?.content || '...';

      const photoMatch = reply.match(/\[PHOTO:\s*([^\]]+)\]/i);
      if (photoMatch) {
        const photoPrompt = photoMatch[1];
        reply = reply.replace(photoMatch[0], '').trim();
        if (reply) pushMsg(char.id, { role: 'assistant', text: reply });
        setTyping(false);
        
        const img = await generatePhoto(photoPrompt, char);
        
        if (img && img.startsWith('ERROR:')) {
           // Если Cloudflare выдал ошибку — покажем её
           pushMsg(char.id, { role: 'assistant', text: img });
        } else if (img) {
           pushMsg(char.id, { role: 'assistant', image: img });
        } else {
           pushMsg(char.id, { role: 'assistant', text: '(не смогла отправить фото)' });
        }
        return;
      }
      pushMsg(char.id, { role: 'assistant', text: reply });
    } catch (e) {
      pushMsg(char.id, { role: 'assistant', text: `[Ошибка сети: ${e.message}]` });
    }
    setTyping(false);
  }

  if (showSettings) {
    return (
      <div className="settings">
        <h2>Настройки</h2>
        <label>OpenRouter API Key</label>
        <input value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="sk-or-v1-..." />
        <label>Cloudflare AccountID:Token (для фото)</label>
        <input value={imgUrl} onChange={e => setImgUrl(e.target.value)} placeholder="accountId:token" />
        <button onClick={() => setShowSettings(false)} disabled={!apiKey}>Сохранить</button>
        <p className="hint">Ключ OpenRouter: openrouter.ai/keys. Формат для фото: ID:Токен</p>
      </div>
    );
  }

  if (active) {
    return (
      <div className="chat">
        <div className="header">
          <button className="back" onClick={() => setActive(null)}>‹</button>
          <span className="avatar">{active.avatar}</span>
          <div><div className="name">{active.name}</div><div className="status">{typing ? 'печатает...' : 'онлайн'}</div></div>
          <button className="gear" onClick={() => setShowSettings(true)}>⚙</button>
        </div>
        <div className="messages">
          {msgs.map((m, i) => (
            <div key={i} className={`bubble ${m.role}`}>
              {m.image ? <img src={m.image} alt="" /> : m.text}
            </div>
          ))}
          {typing && <div className="bubble assistant typing"><span></span><span></span><span></span></div>}
          <div ref={bottomRef} />
        </div>
        <div className="inputbar">
          <input value={input} onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && send()}
            placeholder="Напиши..." />
          <button onClick={send} disabled={typing}>➤</button>
        </div>
      </div>
    );
  }

  return (
    <div className="list">
      <h1>LustChat</h1>
      {CHARACTERS.map(c => {
        const last = (chats[c.id] || []).slice(-1)[0];
        return (
          <div key={c.id} className="card" onClick={() => setActive(c)}>
            <span className="avatar big">{c.avatar}</span>
            <div className="info">
              <div className="name">{c.name}</div>
              <div className="desc">{last ? (last.image ? '📷 фото' : last.text) : c.desc}</div>
            </div>
          </div>
        );
      })}
      <button className="gearfloat" onClick={() => setShowSettings(true)}>⚙</button>
    </div>
  );
}
