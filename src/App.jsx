import { useState, useEffect, useRef } from 'react';
import { CHARACTERS } from './characters.js';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
// Список моделей: если первая занята, пробуем вторую, потом третью
const MODELS = [
  'thedrummer/cydonia-24b-v4.1',
  'cognitivecomputations/dolphin-mistral-24b-venice-edition',
  'meta-llama/llama-3.3-70b-instruct'
];

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, val) { localStorage.setItem(key, JSON.stringify(val)); }

export default function App() {
  const [apiKey, setApiKey] = useState(() => load('lc_key', ''));
  const [showSettings, setShowSettings] = useState(!apiKey);
  const [active, setActive] = useState(null);
  const [chats, setChats] = useState(() => load('lc_chats', {}));
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => save('lc_chats', chats), [chats]);
  useEffect(() => save('lc_key', apiKey), [apiKey]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [chats, typing, active]);

  const msgs = active ? (chats[active.id] || []) : [];

  function pushMsg(charId, msg) {
    setChats(prev => ({ ...prev, [charId]: [...(prev[charId] || []), msg] }));
  }

  function clearChats() {
    if (window.confirm("Вы уверены, что хотите удалить ВСЮ переписку? Это действие нельзя отменить.")) {
      setChats({});
      localStorage.removeItem('lc_chats');
    }
  }

  async function generatePhoto(prompt, char) {
    const full = `${char.look}. ${prompt}`;
    for (let i = 0; i < 3; i++) {
      try {
        const r = await fetch('/api/image', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: full })
        });
        const data = await r.json();
        if (r.ok && data.image) {
          return data.image; 
        }
      } catch (e) {
        console.log(`Попытка ${i + 1} не удалась: ${e.message}`);
      }
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
    return "ERROR: Не удалось получить картинку после 3 попыток";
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

    let reply = null;
    let lastError = '';

    // Перебираем модели, пока какая-нибудь не ответит
    for (const model of MODELS) {
      try {
        const res = await fetch(OPENROUTER_URL, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': location.origin,
          },
          body: JSON.stringify({
            model: model,
            messages: [{ role: 'system', content: char.prompt }, ...history],
            temperature: 0.9,
          }),
        });
        
        const data = await res.json();
        
        if (res.ok && data.choices?.[0]?.message?.content) {
          reply = data.choices[0].message.content;
          break; // Успех, выходим из цикла
        } else {
          lastError = data.error?.message || `Ошибка модели ${model}`;
          console.warn(`Model ${model} failed: ${lastError}`);
        }
      } catch (e) {
        lastError = e.message;
        console.warn(`Fetch error for ${model}: ${e.message}`);
      }
    }

    if (!reply) {
       pushMsg(char.id, { role: 'assistant', text: `[Все модели недоступны. Последняя ошибка: ${lastError}]` });
       setTyping(false);
       return;
    }

    // Ищем маркер, даже если он очень длинный
    const photoMatch = reply.match(/\[IMG:\s*([\s\S]*?)\]/i);
    
    if (photoMatch) {
      const photoPrompt = photoMatch[1];
      
      // Вырезаем маркер из текста
      reply = reply.replace(photoMatch[0], '').trim();
      
      // Удаляем хэштеги и лишние технические приписки
      reply = reply.replace(/#\w+/g, '').trim();
      reply = reply.split('Промпт:')[0].split('Prompt:')[0].trim();

      if (reply) pushMsg(char.id, { role: 'assistant', text: reply });
      
      const img = await generatePhoto(photoPrompt, char);
      
      if (img && img.startsWith('ERROR:')) {
         pushMsg(char.id, { role: 'assistant', text: img });
      } else if (img) {
         pushMsg(char.id, { role: 'assistant', image: img });
      } else {
         pushMsg(char.id, { role: 'assistant', text: '(не смогла отправить картинку)' });
      }
      return;
    }
    
    pushMsg(char.id, { role: 'assistant', text: reply });
    setTyping(false);
  }

  if (showSettings) {
    return (
      <div className="settings">
        <h2>Настройки</h2>
        <label>OpenRouter API Key</label>
        <input value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="sk-or-v1-..." />
        <p className="hint">Ключ OpenRouter: openrouter.ai/keys.</p>
        
        <button onClick={() => setShowSettings(false)} disabled={!apiKey} style={{ marginBottom: '15px' }}>
          Сохранить
        </button>

        <button 
          onClick={clearChats} 
          style={{ backgroundColor: '#d9534f', border: 'none', color: 'white', padding: '12px', borderRadius: '8px', width: '100%', fontWeight: 'bold', cursor: 'pointer' }}
        >
          Очистить всю переписку
        </button>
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
