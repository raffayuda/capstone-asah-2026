import axios from 'axios'

import { env } from '../config/env.js'

const WEATHER_MULTIPLIER = {
  Clear: 1.0,
  Windy: 1.08,
  Foggy: 1.15,
  Rainy: 1.28,
  Snowy: 1.3,
}

const TRAFFIC_MULTIPLIER = {
  Low: 1.0,
  Medium: 1.22,
  High: 1.48,
}

export function inferTimeOfDay(date = new Date()) {
  const hourText = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    hour12: false,
  }).format(date)

  const hour = Number.parseInt(hourText, 10)
  if (hour >= 5 && hour < 11) return 'Morning'
  if (hour >= 11 && hour < 16) return 'Afternoon'
  if (hour >= 16 && hour < 20) return 'Evening'
  return 'Night'
}

export function inferTrafficLevel(timeOfDay) {
  if (timeOfDay === 'Morning' || timeOfDay === 'Evening') return 'Medium'
  return 'Low'
}

function heuristicEstimate({
  distanceKm,
  weather,
  trafficLevel,
  preparationTimeMin,
  courierExperienceYrs,
}) {
  const weatherMult = WEATHER_MULTIPLIER[weather] ?? 1.0
  const trafficMult = TRAFFIC_MULTIPLIER[trafficLevel] ?? 1.0
  const experienceReduction = Math.min(4, Math.max(0, courierExperienceYrs * 0.4))
  const travelMinutes = distanceKm * 3.1 * weatherMult * trafficMult
  const raw = Math.max(8, preparationTimeMin + travelMinutes - experienceReduction)
  const estimatedMinutes = Math.round(raw)
  const maeMinutes = 6.1

  return {
    estimatedMinutes,
    minMinutes: Math.max(6, Math.round(raw - maeMinutes)),
    maxMinutes: Math.max(estimatedMinutes + 3, Math.round(raw + maeMinutes)),
    selectedModel: 'heuristic_fallback',
    maeMinutes,
    source: 'heuristic_fallback',
  }
}

export async function estimateDeliveryEta({
  distanceKm = 3,
  weather = 'Clear',
  trafficLevel,
  timeOfDay,
  vehicleType = 'Scooter',
  quantity = 1,
  courierExperienceYrs = 3,
  scheduledAt = null,
} = {}) {
  const refDate = scheduledAt ? new Date(scheduledAt) : new Date()
  const resolvedTimeOfDay =
    timeOfDay || inferTimeOfDay(Number.isNaN(refDate.getTime()) ? new Date() : refDate)
  const resolvedTraffic = trafficLevel || inferTrafficLevel(resolvedTimeOfDay)
  const safeDistance = Math.min(Math.max(Number(distanceKm) || 3, 0.2), 50)
  const safeQty = Math.min(Math.max(Number(quantity) || 1, 1), 99)
  const preparationTimeMin = Math.min(30, 5 + (safeQty - 1) * 2)

  const baseUrl = (env.ML_SERVICE_URL?.trim() || env.AI_SERVICE_URL?.trim() || '').replace(/\/$/, '')
  if (baseUrl) {
    try {
      const response = await axios.post(
        `${baseUrl}/predict-delivery-eta`,
        {
          distance_km: safeDistance,
          weather,
          traffic_level: resolvedTraffic,
          time_of_day: resolvedTimeOfDay,
          vehicle_type: vehicleType,
          preparation_time_min: preparationTimeMin,
          courier_experience_yrs: courierExperienceYrs,
        },
        {
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          timeout: env.ML_TIMEOUT_MS,
        },
      )

      const data = response.data
      if (typeof data?.estimated_minutes === 'number') {
        return {
          estimatedMinutes: data.estimated_minutes,
          minMinutes: data.min_minutes,
          maxMinutes: data.max_minutes,
          selectedModel: data.selected_model || 'ridge',
          maeMinutes: data.mae_minutes ?? 6.1,
          source: 'ml_service',
          inputs: {
            distanceKm: safeDistance,
            weather,
            trafficLevel: resolvedTraffic,
            timeOfDay: resolvedTimeOfDay,
            vehicleType,
            preparationTimeMin,
          },
        }
      }
    } catch (error) {
      console.warn('[delivery-eta] ML service gagal, memakai fallback:', error?.message)
    }
  }

  return {
    ...heuristicEstimate({
      distanceKm: safeDistance,
      weather,
      trafficLevel: resolvedTraffic,
      preparationTimeMin,
      courierExperienceYrs,
    }),
    inputs: {
      distanceKm: safeDistance,
      weather,
      trafficLevel: resolvedTraffic,
      timeOfDay: resolvedTimeOfDay,
      vehicleType,
      preparationTimeMin,
    },
  }
}
