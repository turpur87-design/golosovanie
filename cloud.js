// Общий облачный модуль голосования по номинациям (GitHub Pages + Supabase Storage)
(function (global) {
    const SB_URL = 'https://pegkcclwtwxmngczcqtk.supabase.co';
    const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBlZ2tjY2x3dHd4bW5nY3pjcXRrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5NjQ3OTksImV4cCI6MjEwNDU0MDc5OX0.AR2bUswLEm5pJ4ORsfQiNqZMlvcp0b5LhZaMr0FtKew';
    const SB_BUCKET = 'kiosk-media';
    const CONFIG_PATH = 'voting/config_v2.json';

    const DEFAULT_CONFIG = {
        activeIndex: 0,
        isWinnerScreen: false,
        oneVotePerDevice: true,
        hideResultsOnScreen: true,
        showResultsOnPhone: false,
        customVoteUrl: '',
        customBgUrl: '',
        sponsorTitle: '',
        sponsorLogos: [],
        sponsorLogoHeight: 56,
        sponsorGap: 36,
        sponsorMarquee: false,
        nominations: [
            {
                id: 'nom_tamada',
                roundId: 'nom_tamada_r1',
                title: 'САМЫЙ ЛУЧШИЙ ТАМАДА',
                subtitle: 'Отсканируйте QR-код и выберите лучшего ведущего вечера!',
                winnerPhrase: 'Вы — самый лучший тамада!',
                isOpen: true,
                candidates: [
                    { id: 'cand_1', name: 'Бектемир Ильдарович', role: 'Ведущий и шоумен', photo: '', color: '#f59e0b' },
                    { id: 'cand_2', name: 'Тимур Беков', role: 'Тамада-импровизатор', photo: '', color: '#ec4899' },
                    { id: 'cand_3', name: 'Азамат Садыков', role: 'Мастер тостов и юмора', photo: '', color: '#38bdf8' }
                ]
            },
            {
                id: 'nom_music',
                roundId: 'nom_music_r1',
                title: 'ЛУЧШИЙ МУЗЫКАНТ',
                subtitle: 'Отдайте голос за самое яркое музыкальное выступление!',
                winnerPhrase: 'Вы — лучший музыкант вечера!',
                isOpen: true,
                candidates: [
                    { id: 'cand_m1', name: 'Айдай Нурланова', role: 'Вокал и эстрада', photo: '', color: '#a855f7' },
                    { id: 'cand_m2', name: 'Данияр Касымов', role: 'Комуз и живой звук', photo: '', color: '#22c55e' }
                ]
            },
            {
                id: 'nom_operator',
                roundId: 'nom_operator_r1',
                title: 'ЛУЧШИЙ ОПЕРАТОР',
                subtitle: 'Кто поймал самые крутые кадры сегодняшнего праздника?',
                winnerPhrase: 'Вы — лучший оператор!',
                isOpen: true,
                candidates: [
                    { id: 'cand_o1', name: 'Эрлан Асанов', role: 'Видеограф', photo: '', color: '#38bdf8' },
                    { id: 'cand_o2', name: 'Руслан Алиев', role: 'Фотограф и аэросъёмка', photo: '', color: '#f59e0b' }
                ]
            }
        ]
    };

    async function getVotingConfig() {
        try {
            const r = await fetch(`${SB_URL}/storage/v1/object/public/${SB_BUCKET}/${CONFIG_PATH}?_t=${Date.now()}`, { cache: 'no-store' });
            if (r.ok) {
                const cfg = await r.json();
                if (cfg && Array.isArray(cfg.nominations) && cfg.nominations.length > 0) {
                    return cfg;
                }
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
                    createdAt: it.created_at || ''
                };
            });
    }

    async function castCloudVote(roundId, candidateId, deviceId) {
        const safeCand = String(candidateId).replace(/[^a-zA-Z0-9_-]/g, '_');
        const safeDev = String(deviceId || ('d' + Date.now())).replace(/[^a-zA-Z0-9_-]/g, '_');
        const filePath = `voting/votes/${roundId || 'r1'}/${safeCand}__${safeDev}.json`;

        const r = await fetch(`${SB_URL}/storage/v1/object/${SB_BUCKET}/${filePath}`, {
            method: 'POST',
            headers: {
                'apikey': SB_KEY,
                'Authorization': `Bearer ${SB_KEY}`,
                'Content-Type': 'application/json',
                'x-upsert': 'true'
            },
            body: JSON.stringify({ candidateId, deviceId, ts: Date.now() })
        });
        if (!r.ok) throw new Error('Ошибка отправки голоса');
        return true;
    }

    async function uploadCandidatePhoto(blob, prefix = 'cand') {
        const filePath = `voting/photos/${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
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

    async function uploadSponsorLogo(file) {
        const mime = file.type || 'image/png';
        const ext = mime.includes('svg') ? 'svg' : (mime.includes('webp') ? 'webp' : (mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png'));
        const filePath = `voting/photos/sponsor_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
        const r = await fetch(`${SB_URL}/storage/v1/object/${SB_BUCKET}/${filePath}`, {
            method: 'POST',
            headers: {
                'apikey': SB_KEY,
                'Authorization': `Bearer ${SB_KEY}`,
                'Content-Type': mime,
                'x-upsert': 'true'
            },
            body: file
        });
        if (!r.ok) throw new Error('Ошибка загрузки логотипа');
        return `${SB_URL}/storage/v1/object/public/${SB_BUCKET}/${filePath}`;
    }

    global.VotingCloud = {
        getVotingConfig,
        saveVotingConfig,
        getVotesList,
        castCloudVote,
        uploadCandidatePhoto,
        uploadSponsorLogo
    };
})(window);
