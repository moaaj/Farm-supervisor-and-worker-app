const express = require('express');
const router = express.Router();

const getWeatherIcon = (condition) => {
  const icons = {
    'Sunny': 'sun.max.fill',
    'Partly Cloudy': 'cloud.sun.fill',
    'Cloudy': 'cloud.fill',
    'Light Rain': 'cloud.rain.fill',
    'Clear': 'moon.stars.fill',
  };
  return icons[condition] || 'sun.max.fill';
};

const getWeatherData = () => ({
  temperature: null,
  condition: null,
  humidity: null,
  windSpeed: null,
  location: 'Farm Location',
  icon: 'sun.max.fill',
  forecast: [],
  lastUpdated: new Date().toISOString(),
});

const WEATHER_CODE_MAP = {
  0: "Clear",
  1: "Partly Cloudy",
  2: "Partly Cloudy",
  3: "Cloudy",
  45: "Cloudy",
  48: "Cloudy",
  51: "Light Rain",
  53: "Light Rain",
  55: "Light Rain",
  61: "Light Rain",
  63: "Light Rain",
  65: "Light Rain",
  80: "Light Rain",
  81: "Light Rain",
  82: "Light Rain",
};

function safeNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

async function fetchRealtimeWeather({ latitude, longitude }) {
  const lat = safeNumber(latitude, Number(process.env.FARM_DEFAULT_LAT || 23.8103));
  const lon = safeNumber(longitude, Number(process.env.FARM_DEFAULT_LON || 90.4125));

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m&timezone=auto`;
  const reverseUrl = `https://geocoding-api.open-meteo.com/v1/reverse?latitude=${lat}&longitude=${lon}&language=en&count=1`;

  const [weatherRes, reverseRes] = await Promise.all([
    fetch(weatherUrl),
    fetch(reverseUrl),
  ]);

  if (!weatherRes.ok) {
    throw new Error(`Weather provider failed with status ${weatherRes.status}`);
  }

  const weatherJson = await weatherRes.json();
  const reverseJson = reverseRes.ok ? await reverseRes.json() : null;
  const current = weatherJson?.current || {};
  const weatherCode = Number(current.weather_code ?? 0);
  const condition = WEATHER_CODE_MAP[weatherCode] || "Sunny";
  const location = reverseJson?.results?.[0]
    ? [reverseJson.results[0].name, reverseJson.results[0].admin1, reverseJson.results[0].country]
      .filter(Boolean)
      .join(", ")
    : `Lat ${lat.toFixed(4)}, Lon ${lon.toFixed(4)}`;

  return {
    temperature: Math.round(safeNumber(current.temperature_2m, 0)),
    condition,
    humidity: Math.round(safeNumber(current.relative_humidity_2m, 0)),
    windSpeed: Math.round(safeNumber(current.wind_speed_10m, 0)),
    location,
    icon: getWeatherIcon(condition),
    forecast: [],
    lastUpdated: new Date().toISOString(),
  };
}

const getTodaysOverview = () => ({
  activeTasks: { value: 0, trend: '0', trendType: 'info' },
  workers: { value: 0, trend: 'offline', trendType: 'status' },
  maintenance: { value: 0, trend: 'none', trendType: 'info' },
  areas: { value: 0, trend: 'none', trendType: 'status' },
  completedToday: { value: 0, trend: 'tasks', trendType: 'info' },
  pendingApprovals: { value: 0, trend: 'pending', trendType: 'info' },
});

const getAnnouncements = () => [];

const getRecentActivity = () => [];

// ============ API ROUTES ============

// GET /api/dashboard - Get all dashboard data
router.get('/', (req, res) => {
  try {
    const dashboardData = {
      weather: getWeatherData(),
      overview: getTodaysOverview(),
      announcements: getAnnouncements(),
      recentActivity: getRecentActivity(),
      lastUpdated: new Date().toISOString(),
    };
    
    res.json({
      success: true,
      data: dashboardData,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to fetch dashboard data',
    });
  }
});

// GET /api/dashboard/weather - Get weather data only
router.get('/weather', async (req, res) => {
  try {
    const weather = await fetchRealtimeWeather({
      latitude: req.query.latitude,
      longitude: req.query.longitude,
    });
    res.json({
      success: true,
      data: weather,
    });
  } catch (error) {
    console.error('Realtime weather fetch failed:', error?.message || error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch weather data',
    });
  }
});

// GET /api/dashboard/overview - Get today's overview
router.get('/overview', (req, res) => {
  try {
    res.json({
      success: true,
      data: getTodaysOverview(),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to fetch overview data',
    });
  }
});

// GET /api/dashboard/announcements - Get announcements
router.get('/announcements', (req, res) => {
  try {
    res.json({
      success: true,
      data: getAnnouncements(),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to fetch announcements',
    });
  }
});

// POST /api/dashboard/announcements/:id/read - Mark announcement as read
router.post('/announcements/:id/read', (req, res) => {
  try {
    const { id } = req.params;
    // In production, update database
    res.json({
      success: true,
      message: `Announcement ${id} marked as read`,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to update announcement',
    });
  }
});

// GET /api/dashboard/activity - Get recent activity
router.get('/activity', (req, res) => {
  try {
    const { limit = 10 } = req.query;
    const activities = getRecentActivity().slice(0, parseInt(limit));
    
    res.json({
      success: true,
      data: activities,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to fetch activity data',
    });
  }
});

module.exports = router;

