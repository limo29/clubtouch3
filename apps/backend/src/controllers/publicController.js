const prisma = require('../utils/prisma');
const highscoreController = require('./highscoreController');
const highscoreService = require('../services/highscoreService');

/**
 * Gemeinsamer PIN für die öffentliche Guthaben-Abfrage (hängt z.B. an der Theke aus), damit nicht
 * jeder im Internet per Name Kontostände abrufen kann. Fehlversuche werden je IP gebremst
 * (In-Memory wie die Login-Bremse in authController).
 */
const BALANCE_PIN = String(process.env.PUBLIC_BALANCE_PIN || '666');
// Anzahl der Buchungen (Einkäufe, Aufladungen, Stornos zusammen), die die öffentliche Kontostand-Abfrage zeigt
const HISTORY_LIMIT = 50;
const MAX_PIN_FAILS = 10;

/**
 * Eigener Clubscore-Platz (nach Umsatz) für die Kontostand-Abfrage – auch jenseits der Top 20, die der
 * Fernseher zeigt. { day, year } je { rank, score, gapToPrev, participants } oder null (noch nichts gekauft).
 * Ausgeblendete Kunden und Fehler: null (der Kontostand kommt trotzdem).
 */
async function clubscoreStanding(customerId) {
    try {
        const [day, year] = await Promise.all([
            highscoreService.getCustomerPosition(customerId, 'DAILY', 'AMOUNT'),
            highscoreService.getCustomerPosition(customerId, 'YEARLY', 'AMOUNT'),
        ]);
        if (day?.hidden || year?.hidden) return null;
        const pick = (p) => (p ? { rank: p.rank, score: p.score, gapToPrev: p.gapToPrev, participants: p.participants } : null);
        return { day: pick(day), year: pick(year) };
    } catch (err) {
        console.error('Clubscore-Platz für Kontostand fehlgeschlagen:', err);
        return null;
    }
}
const PIN_WINDOW_MS = 15 * 60 * 1000;
const pinFails = new Map();
function isPinThrottled(ip) {
    const entry = pinFails.get(ip);
    if (!entry) return false;
    if (Date.now() - entry.first > PIN_WINDOW_MS) { pinFails.delete(ip); return false; }
    return entry.count >= MAX_PIN_FAILS;
}
function notePinFailure(ip) {
    const now = Date.now();
    const entry = pinFails.get(ip);
    if (!entry || now - entry.first > PIN_WINDOW_MS) pinFails.set(ip, { first: now, count: 1 });
    else entry.count += 1;
    if (pinFails.size > 5000) pinFails.clear();
}

class PublicController {
    // Clubscore: dieselben Handler wie /api/highscore (dort mit Fehlerbehandlung)
    getHighscore(req, res) {
        return highscoreController.getHighscore(req, res);
    }

    getAllHighscores(req, res) {
        return highscoreController.getAllHighscores(req, res);
    }

    getGoalsProgress(req, res) {
        return highscoreController.getGoalsProgress(req, res);
    }

    getHighscoreDisplay(req, res) {
        return highscoreController.getDisplay(req, res);
    }

    // Frühere Jahreswertungen, nur Platz 1-3 (Public-Display)
    getArchive(req, res) {
        return highscoreController.getPublicArchive(req, res);
    }

    // Public Ads
    async getAds(req, res) {
        try {
            const ads = await prisma.adSlide.findMany({
                where: { active: true },
                orderBy: { order: 'asc' }
            });
            res.json(ads);
        } catch (error) {
            console.error(error);
            res.status(500).json({ error: 'Fehler beim Laden der Werbung' });
        }
    }

    // Artikel für das Menü-Element der Werbe-Slides (öffentliches Display, kein Login).
    // Bewusst minimal: keine Bestände, keine EK-Daten, nur aktive Artikel.
    async getMenuArticles(req, res) {
        try {
            const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
            const articles = await prisma.article.findMany({
                where: {
                    active: true,
                    ...(category ? { category: { equals: category, mode: 'insensitive' } } : {})
                },
                orderBy: [{ order: 'asc' }, { name: 'asc' }],
                select: { id: true, name: true, price: true, category: true, unit: true }
            });
            res.json({ articles });
        } catch (error) {
            console.error(error);
            res.status(500).json({ error: 'Fehler beim Laden der Artikel' });
        }
    }

    // Guthaben per Name + gemeinsamem PIN. Falscher PIN und unbekannter Name zählen als Fehlversuch.
    async checkBalance(req, res) {
        try {
            const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
            const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
            if (!name || !pin) {
                return res.status(400).json({ error: 'Name und PIN sind erforderlich' });
            }
            if (isPinThrottled(req.ip)) {
                return res.status(429).json({ error: 'Zu viele Fehlversuche. Bitte in 15 Minuten erneut versuchen.' });
            }
            // 403 statt 401: bei 401 versucht das Frontend einen Token-Refresh und leitet zum Login
            if (pin !== BALANCE_PIN) {
                notePinFailure(req.ip);
                return res.status(403).json({ error: 'PIN ist falsch' });
            }

            // Case-insensitive search
            const customer = await prisma.customer.findFirst({
                where: {
                    name: {
                        equals: name,
                        mode: 'insensitive'
                    }
                },
                select: {
                    id: true,
                    name: true,
                    balance: true,
                    // alle Buchungsarten, auch die REFUND-Gegenbuchung eines Stornos
                    transactions: {
                        take: HISTORY_LIMIT,
                        orderBy: { createdAt: 'desc' },
                        include: {
                            items: {
                                include: { article: true }
                            }
                        }
                    },
                    accountTopUps: {
                        take: HISTORY_LIMIT,
                        orderBy: { createdAt: 'desc' }
                    }
                }
            });

            if (!customer) {
                notePinFailure(req.ip);
                return res.status(404).json({ error: 'Kunde nicht gefunden' });
            }

            // Historie wie customerService.getHistory, vereinfacht. amount = Wirkung auf das Guthaben:
            // bar/Karte bezahlte Einkäufe 0 (paymentMethod sagt, wie bezahlt wurde). Ein stornierter
            // Einkauf behält seinen Betrag (cancelled: true), die REFUND-Zeile bucht ihn positiv zurück,
            // so ergibt die Liste zusammen den richtigen Saldo.
            const history = [
                ...customer.transactions.map(t => ({
                    type: 'PURCHASE',
                    txType: t.type,
                    date: t.createdAt,
                    amount: t.paymentMethod !== 'ACCOUNT' ? 0 : -Number(t.totalAmount),
                    paymentMethod: t.paymentMethod,
                    items: t.items.map(i => `${Math.abs(Number(i.quantity))}x ${i.article.name}`).join(', '),
                    cancelled: t.cancelled,
                    isRefund: t.type === 'REFUND'
                })),
                ...customer.accountTopUps.map(t => ({
                    type: 'TOPUP',
                    date: t.createdAt,
                    amount: Number(t.amount),
                    method: t.method
                }))
            ].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, HISTORY_LIMIT);

            res.json({
                name: customer.name,
                balance: customer.balance,
                history,
                clubscore: await clubscoreStanding(customer.id)
            });
        } catch (error) {
            console.error(error);
            res.status(500).json({ error: 'Fehler beim Abrufen des Kontostands' });
        }
    }
}

module.exports = new PublicController();
