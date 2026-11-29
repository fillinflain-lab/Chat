import { useState, useEffect, useRef } from 'react';
import { CHARACTERS } from './characters.js';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const MODEL = 'thedrummer/cydonia-24b-v4.1';

// ... (остальной код без изменений до generatePhoto)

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
      const photoMatch = reply.match(/\[IMG:\s*([\s\S]*?)\]/i);
      
      if (photoMatch) {
        const photoPrompt = photoMatch[1];
        reply = reply.replace(photoMatch[0], '').trim();
        reply = reply.split('Промпт:')[0].split('Prompt:')[0].trim();

        if (reply) pushMsg(char.id, { role: 'assistant', text: reply });
        setTyping(false);
        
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
    } catch (e) {
      pushMsg(char.id, { role: 'assistant', text: `[Ошибка сети: ${e.message}]` });
    }
    setTyping(false);
  }

// ... (остальной код без изменений)
