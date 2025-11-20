// API endpoints
const API_URL = 'http://localhost:5000/api/recommend';
const WEATHER_API_URL = 'http://localhost:5000/api/weather';

// Chart instances
let temperatureChart = null;
let humidityChart = null;
let rainfallChart = null;

async function getRecommendation() {
    // Get input values
    const location = document.getElementById('location').value.trim();
    const N = parseFloat(document.getElementById('N').value);
    const P = parseFloat(document.getElementById('P').value);
    const K = parseFloat(document.getElementById('K').value);
    const ph = parseFloat(document.getElementById('ph').value);

    // Validate inputs
    if (!location) {
        showError('Please enter a location.');
        return;
    }

    if (isNaN(N) || isNaN(P) || isNaN(K) || isNaN(ph)) {
        showError('Please fill in all soil parameter fields with valid numbers.');
        return;
    }

    if (ph < 0 || ph > 14) {
        showError('pH must be between 0 and 14.');
        return;
    }

    // Hide error and results, show loading
    document.getElementById('errorSection').style.display = 'none';
    document.getElementById('resultsSection').style.display = 'none';
    document.getElementById('loadingSection').style.display = 'block';
    document.getElementById('loadingSection').querySelector('p').textContent = 
        'Fetching weather data for ' + location + '...';

    try {
        // Step 1: Fetch weather data
        const weatherResponse = await fetch(WEATHER_API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ location: location })
        });

        const weatherData = await weatherResponse.json();

        if (!weatherResponse.ok) {
            throw new Error(weatherData.error || 'Failed to fetch weather data');
        }

        if (!weatherData.success) {
            throw new Error('Invalid weather data response');
        }

        // Extract weather parameters
        const temperature = weatherData.current.temperature;
        const humidity = weatherData.current.humidity;
        // Use average daily rainfall from forecast or current
        const forecast = weatherData.forecast || [];
        const avgRainfall = forecast.length > 0 
            ? forecast.reduce((sum, f) => sum + f.rainfall, 0) / forecast.length * 8 // Convert to daily
            : weatherData.current.rainfall;

        document.getElementById('loadingSection').querySelector('p').textContent = 
            'Analyzing soil and weather data with AI model...';

        // Step 2: Get crop recommendation
        const response = await fetch(API_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                N: N,
                P: P,
                K: K,
                temperature: temperature,
                humidity: humidity,
                ph: ph,
                rainfall: avgRainfall
            })
        });

        const data = await response.json();

        // Hide loading
        document.getElementById('loadingSection').style.display = 'none';

        if (!response.ok) {
            throw new Error(data.error || 'Failed to get recommendation');
        }

        if (data.success) {
            // Display results
            displayRecommendation(data, weatherData);
        } else {
            throw new Error('Invalid response from server');
        }

    } catch (error) {
        // Hide loading
        document.getElementById('loadingSection').style.display = 'none';
        
        // Show error
        showError(`Error: ${error.message}. Make sure the Flask server is running on port 5000.`);
        console.error('Error:', error);
    }
}

function displayRecommendation(data, weatherData) {
    const cropName = data.crop;
    const tips = data.tips || [];
    const currentWeather = weatherData.current;
    const forecast = weatherData.forecast || [];

    // Display crop recommendation
    const cropHTML = `
        <div class="info-grid">
            <div class="info-item" style="grid-column: 1 / -1;">
                <strong>🌾 Recommended Crop:</strong>
                <span style="font-size: 1.5em; color: #667eea; font-weight: bold; display: block; margin-top: 10px;">
                    ${cropName}
                </span>
            </div>
            <div class="info-item">
                <strong>📍 Location:</strong>
                ${weatherData.location}, ${weatherData.country}
            </div>
            <div class="info-item">
                <strong>🌡️ Current Temperature:</strong>
                ${currentWeather.temperature.toFixed(1)}°C
            </div>
            <div class="info-item">
                <strong>💧 Current Humidity:</strong>
                ${currentWeather.humidity}%
            </div>
        </div>
        <p style="margin-top: 15px; padding: 12px; background: white; border-radius: 8px;">
            <strong>✨ Why this crop?</strong><br>
            Based on your soil nutrient levels (N: ${document.getElementById('N').value}, 
            P: ${document.getElementById('P').value}, K: ${document.getElementById('K').value}), 
            weather conditions (Temperature: ${currentWeather.temperature.toFixed(1)}°C, 
            Humidity: ${currentWeather.humidity}%), 
            soil pH (${document.getElementById('ph').value}), and rainfall 
            (${currentWeather.rainfall.toFixed(1)} mm), our AI model recommends 
            <strong>${cropName}</strong> as the most suitable crop for your conditions.
        </p>
    `;

    document.getElementById('cropRecommendation').innerHTML = cropHTML;

    // Display farming tips
    let tipsHTML = '';
    if (tips.length > 0) {
        tipsHTML = '<ul style="margin-left: 20px; margin-top: 10px;">';
        tips.forEach(tip => {
            tipsHTML += `<li style="margin-bottom: 10px; line-height: 1.6;">${tip}</li>`;
        });
        tipsHTML += '</ul>';
    } else {
        tipsHTML = '<p>No specific tips available for these conditions.</p>';
    }

    document.getElementById('farmingTips').innerHTML = tipsHTML;

    // Display weather forecast with charts
    displayWeatherForecast(weatherData);

    // Show results section
    document.getElementById('resultsSection').style.display = 'block';
    
    // Scroll to results
    document.getElementById('resultsSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function displayWeatherForecast(weatherData) {
    const current = weatherData.current;
    const forecast = weatherData.forecast || [];

    // Group forecast by day
    const dailyForecast = {};
    forecast.forEach(item => {
        const date = new Date(item.datetime);
        const dayKey = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
        
        if (!dailyForecast[dayKey]) {
            dailyForecast[dayKey] = {
                temps: [],
                humidities: [],
                rainfalls: [],
                descriptions: [],
                icons: []
            };
        }
        
        dailyForecast[dayKey].temps.push(item.temperature);
        dailyForecast[dayKey].humidities.push(item.humidity);
        dailyForecast[dayKey].rainfalls.push(item.rainfall);
        dailyForecast[dayKey].descriptions.push(item.description);
        dailyForecast[dayKey].icons.push(item.icon);
    });

    // Calculate daily averages
    const days = Object.keys(dailyForecast).slice(0, 5);
    const avgTemps = days.map(day => {
        const temps = dailyForecast[day].temps;
        return (temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1);
    });
    const avgHumidities = days.map(day => {
        const hums = dailyForecast[day].humidities;
        return (hums.reduce((a, b) => a + b, 0) / hums.length).toFixed(0);
    });
    const totalRainfalls = days.map(day => {
        return dailyForecast[day].rainfalls.reduce((a, b) => a + b, 0).toFixed(1);
    });

    // Create weather HTML
    let weatherHTML = `
        <div style="margin-bottom: 20px;">
            <h4 style="color: #667eea; margin-bottom: 15px;">📍 ${weatherData.location}, ${weatherData.country}</h4>
            <div class="current-weather">
                <div style="display: flex; align-items: center; gap: 15px; margin-bottom: 15px;">
                    <img src="http://openweathermap.org/img/wn/${current.icon}@2x.png" alt="${current.description}" style="width: 80px; height: 80px;">
                    <div>
                        <div style="font-size: 2em; font-weight: bold; color: #333;">
                            ${current.temperature.toFixed(1)}°C
                        </div>
                        <div style="color: #666; text-transform: capitalize;">
                            ${current.description}
                        </div>
                    </div>
                </div>
                <div class="info-grid" style="margin-top: 15px;">
                    <div class="info-item">
                        <strong>💧 Humidity:</strong> ${current.humidity}%
                    </div>
                    <div class="info-item">
                        <strong>🌬️ Wind:</strong> ${current.wind_speed.toFixed(1)} m/s
                    </div>
                    <div class="info-item">
                        <strong>📊 Pressure:</strong> ${current.pressure} hPa
                    </div>
                    <div class="info-item">
                        <strong>🌧️ Rainfall:</strong> ${current.rainfall.toFixed(1)} mm
                    </div>
                </div>
            </div>
        </div>

        <div style="margin-top: 30px;">
            <h4 style="color: #667eea; margin-bottom: 15px;">📊 5-Day Forecast</h4>
            
            <div style="margin-bottom: 30px;">
                <canvas id="temperatureChart"></canvas>
            </div>
            
            <div style="margin-bottom: 30px;">
                <canvas id="humidityChart"></canvas>
            </div>
            
            <div style="margin-bottom: 30px;">
                <canvas id="rainfallChart"></canvas>
            </div>

            <div class="weather-grid" style="margin-top: 20px;">
    `;

    days.forEach((day, index) => {
        const icon = dailyForecast[day].icons[0];
        const desc = dailyForecast[day].descriptions[0];
        weatherHTML += `
            <div class="weather-item">
                <div class="day">${day}</div>
                <img src="http://openweathermap.org/img/wn/${icon}.png" alt="${desc}" style="width: 50px; height: 50px; margin: 5px 0;">
                <div class="temp">${avgTemps[index]}°C</div>
                <div class="condition" style="text-transform: capitalize;">${desc}</div>
                <div style="font-size: 0.85em; color: #888; margin-top: 5px;">
                    💧 ${avgHumidities[index]}% | 🌧️ ${totalRainfalls[index]}mm
                </div>
            </div>
        `;
    });

    weatherHTML += `
            </div>
        </div>
    `;

    document.getElementById('weatherForecast').innerHTML = weatherHTML;

    // Create charts
    createCharts(days, avgTemps, avgHumidities, totalRainfalls);
}

function createCharts(days, temps, humidities, rainfalls) {
    const chartOptions = {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
            legend: {
                display: true,
                position: 'top',
            }
        }
    };

    // Destroy existing charts if they exist
    if (temperatureChart) temperatureChart.destroy();
    if (humidityChart) humidityChart.destroy();
    if (rainfallChart) rainfallChart.destroy();

    // Temperature Chart
    const tempCtx = document.getElementById('temperatureChart').getContext('2d');
    temperatureChart = new Chart(tempCtx, {
        type: 'line',
        data: {
            labels: days,
            datasets: [{
                label: 'Temperature (°C)',
                data: temps,
                borderColor: 'rgb(255, 99, 132)',
                backgroundColor: 'rgba(255, 99, 132, 0.2)',
                tension: 0.4,
                fill: true
            }]
        },
        options: chartOptions
    });

    // Humidity Chart
    const humCtx = document.getElementById('humidityChart').getContext('2d');
    humidityChart = new Chart(humCtx, {
        type: 'bar',
        data: {
            labels: days,
            datasets: [{
                label: 'Humidity (%)',
                data: humidities,
                backgroundColor: 'rgba(54, 162, 235, 0.6)',
                borderColor: 'rgba(54, 162, 235, 1)',
                borderWidth: 1
            }]
        },
        options: chartOptions
    });

    // Rainfall Chart
    const rainCtx = document.getElementById('rainfallChart').getContext('2d');
    rainfallChart = new Chart(rainCtx, {
        type: 'bar',
        data: {
            labels: days,
            datasets: [{
                label: 'Rainfall (mm)',
                data: rainfalls,
                backgroundColor: 'rgba(75, 192, 192, 0.6)',
                borderColor: 'rgba(75, 192, 192, 1)',
                borderWidth: 1
            }]
        },
        options: chartOptions
    });
}

function showError(message) {
    document.getElementById('errorMessage').textContent = message;
    document.getElementById('errorSection').style.display = 'block';
    document.getElementById('resultsSection').style.display = 'none';
    
    // Scroll to error
    document.getElementById('errorSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Allow Enter key to submit form
document.addEventListener('DOMContentLoaded', function() {
    const inputs = document.querySelectorAll('input[type="number"], input[type="text"]');
    inputs.forEach(input => {
        input.addEventListener('keypress', function(e) {
            if (e.key === 'Enter') {
                e.preventDefault();
                getRecommendation();
            }
        });
    });
});
