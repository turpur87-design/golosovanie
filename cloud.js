// Общий облачный модуль голосования (работает на GitHub Pages, без Node-сервера)
(function (global) {
    const SB_URL = 'https://pegkcclwtwxmngczcqtk.supabase.co';
    const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBlZ2tjY2x3dHd4bW5nY3pjcXRrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5NjQ3OTksImV4cCI6MjEwNDU0MDc5OX0.AR2bUswLEm5pJ4ORsfQiNqZMlvcp0b5LhZaMr0FtKew';
    const SB_BUCKET = 'kiosk-media';
    const CONFIG_PATH = 'voting/config.json';

    const DEFAULT_CONFIG = {
        roundId: 'r1',
        title: 'ГОЛОСОВАНИЕ ВЕЧЕРА',
        subtitle: 'Отсканируйте QR-код на экране и выберите своего фаворита!',
        isOpen: true,
        oneVotePerDevice: true,
        showResultsOnPhone: true,
        customVoteUrl: '',
        candidates: [
            { id: 'cand_1', name: 'Айдай Нурланова', role: 'Номинация: Лучший голос вечера', photo: '', color: '#f59e0b' },
            { id: 'cand_2', name: 'Тимур Беков', role: 'Номинация: Король танцпола', photo: '', color: '#ec4899' },
            { id: 'cand_3', name: 'Алина Садыкова', role: 'Номинация: Образ года', photo: '', color: '#38bdf8' },
            { id: 'cand_4', name: 'Эрлан Асанов', role: 'Номинация: Душа компании', photo: '', color: '#a855f7' }
        ]
    };

    function encodeName(str) {
        if (!str) return '';
        try {
            const bytes = new TextEncoder().encode(str.trim().slice(0, 24));
            let bin = '';
            bytes.forEach(b => { bin += String.fromCharCode(b); });
            return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        } catch (_) { return ''; }
    }

    function decodeName(b64) {
        if (!b64) return '';
        try {
            let norm = b64.replace(/-/g, '+').replace(/_/g, '/');
            while (norm.length % 4) norm += '=';
            const bin = atob(norm);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            return new TextDecoder().decode(bytes);
        } catch (_) { return ''; }
    }

    async function getVotingConfig() {
        try {
            const r = await fetch(`${SB_URL}/storage/v1/object/public/${SB_BUCKET}/${CONFIG_PATH}?_t=${Date.now()}`, { cache: 'no-store' });
            if (r.ok) {
                const cfg = await r.json();
                if (cfg && Array.isArray(cfg.candidates)) return cfg;
            }
        } catch (_) {}
        return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
    }

    async function saveVotingConfig(cfg) {
        const r = await fetch(`${SB_URL}/storage/v1/object/${SB_BUCKET}/${CONFIG_PATH}`, {
            method: 'POST',
            headers: {
                'apikey': SB_KEY,
                'Authorization': `Bearer ${SB_KEY}`,
                'Content-Type': 'application/json',
                'x-upsert': 'true'
            },
            body: JSON.stringify(cfg)
        });
        if (!r.ok) throw new Error('Не удалось сохранить настройки в облако');
        return cfg;
    }

    async function getVotesList(roundId) {
        const prefix = `voting/votes/${roundId || 'r1'}/`;
        const r = await fetch(`${SB_URL}/storage/v1/object/list/${SB_BUCKET}`, {
            method: 'POST',
            headers: {
                'apikey': SB_KEY,
                'Authorization': `Bearer ${SB_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                prefix,
                limit: 1000,
                offset: 0,
                sortBy: { column: 'created_at', order: 'desc' }
            })
        });
        if (!r.ok) return [];
        const items = await r.json();
        if (!Array.isArray(items)) return [];

        return items
            .filter(it => it && it.name && it.name.endsWith('.json'))
            .map(it => {
                const base = it.name.replace(/\.json$/, '');
                const parts = base.split('__');
                return {
                    candidateId: parts[0] || '',
                    deviceId: parts[1] || '',
                    voterName: decodeName(parts[2] || ''),
                    createdAt: it.created_at || ''
                };
            });
    }

    async function castCloudVote(roundId, candidateId, deviceId, voterName) {
        const safeCand = String(candidateId).replace(/[^a-zA-Z0-9_-]/g, '_');
        const safeDev = String(deviceId || ('d' + Date.now())).replace(/[^a-zA-Z0-9_-]/g, '_');
        const safeName = encodeName(voterName || '');
        const filePath = `voting/votes/${roundId || 'r1'}/${safeCand}__${safeDev}__${safeName}.json`;

        const r = await fetch(`${SB_URL}/storage/v1/object/${SB_BUCKET}/${filePath}`, {
            method: 'POST',
            headers: {
                'apikey': SB_KEY,
                'Authorization': `Bearer ${SB_KEY}`,
                'Content-Type': 'application/json',
                'x-upsert': 'true'
            },
            body: JSON.stringify({ candidateId, deviceId, voterName: (voterName || '').trim(), ts: Date.now() })
        });
        if (!r.ok) throw new Error('Ошибка отправки голоса');
        return true;
    }

    async function uploadCandidatePhoto(blob) {
        const filePath = `voting/photos/cand_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
        const r = await fetch(`${SB_URL}/storage/v1/object/${SB_BUCKET}/${filePath}`, {
            method: 'POST',
            headers: {
                'apikey': SB_KEY,
                'Authorization': `Bearer ${SB_KEY}`,
                'Content-Type': 'image/jpeg',
                'x-upsert': 'true'
            },
            body: blob
        });
        if (!r.ok) throw new Error('Ошибка загрузки фото');
        return `${SB_URL}/storage/v1/object/public/${SB_BUCKET}/${filePath}`;
    }

    global.VotingCloud = {
        getVotingConfig,
        saveVotingConfig,
        getVotesList,
        castCloudVote,
        uploadCandidatePhoto
    };
})(window);
