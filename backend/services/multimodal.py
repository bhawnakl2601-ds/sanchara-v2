import json
import math
import subprocess
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from flask import request, jsonify
from backend.services.fare_engine import get_fare_engine


PROJECT_ROOT = Path(__file__).resolve().parents[2]
METRO_ROOT = PROJECT_ROOT / "metro_frontend"
METRO_DATA = METRO_ROOT / "src" / "data" / "metro.json"

OSRM_BASE = "https://router.project-osrm.org"


def distance_km(lat1, lon1, lat2, lon2):
    radius = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)

    a = (
        math.sin(dp / 2) ** 2
        + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    )
    return 2 * radius * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def _osrm_route(profile, start, end):
    try:
        coordinates = (
            f'{start["lng"]},{start["lat"]};'
            f'{end["lng"]},{end["lat"]}'
        )

        url = (
            f"{OSRM_BASE}/route/v1/{profile}/{coordinates}?"
            + urlencode({
                "overview": "full",
                "geometries": "geojson",
                "steps": "false"
            })
        )

        req = Request(
            url,
            headers={"User-Agent": "SANCHARA-student-project/1.0"}
        )

        with urlopen(req, timeout=3) as response:
            payload = json.loads(response.read().decode("utf-8"))

        if payload.get("code") != "Ok" or not payload.get("routes"):
            return None

        route = payload["routes"][0]

        return {
            "distance_km": round(route["distance"] / 1000, 2),
            "duration_min": round(route["duration"] / 60, 1),
            "geometry": route.get("geometry", {}).get("coordinates", []),
            "source": "OSRM estimate; not live traffic"
        }

    except Exception:
        return None


def _route_profile(profile, start, end, fallback_speed):
    result = _osrm_route(profile, start, end)

    if result:
        return result

    straight = distance_km(
        start["lat"], start["lng"],
        end["lat"], end["lng"]
    )

    factor = 1.25 if profile == "driving" else 1.15
    routed = round(straight * factor, 2)

    return {
        "distance_km": routed,
        "duration_min": round(routed / fallback_speed * 60, 1),
        "geometry": [
            [start["lng"], start["lat"]],
            [end["lng"], end["lat"]]
        ],
        "source": "Fallback estimate; routing service unavailable"
    }


def order_destinations_nearest_first(origin, destinations):
    """Order destinations using fast straight-line distance estimates."""
    current = origin
    remaining = list(destinations)
    ordered = []
    ordering_details = []

    while remaining:
        selected = min(
            remaining,
            key=lambda destination: distance_km(
                current["lat"],
                current["lng"],
                destination["lat"],
                destination["lng"]
            )
        )

        distance = distance_km(
            current["lat"],
            current["lng"],
            selected["lat"],
            selected["lng"]
        )

        ordered.append(selected)

        ordering_details.append({
            "destination": selected["name"],
            "distance_from_previous_km": round(distance, 2),
            "distance_source": "Straight-line estimate"
        })

        remaining.remove(selected)
        current = selected

    return ordered, ordering_details


def nearest_bmtc_stops(router, lat, lon, limit=2, max_distance_km=4.0):
    found = []

    for stop_id, stop in router.stops.items():
        try:
            stop_lat = float(stop.get("lat"))
            stop_lon = float(stop.get("lng", stop.get("lon")))

            distance = distance_km(lat, lon, stop_lat, stop_lon)

            if distance <= max_distance_km:
                found.append({
                    "id": stop_id,
                    "name": stop.get("name"),
                    "lat": stop_lat,
                    "lng": stop_lon,
                    "distance_km": round(distance, 2)
                })

        except (TypeError, ValueError):
            continue

    return sorted(
        found,
        key=lambda item: item["distance_km"]
    )[:limit]


def nearest_metro_stations(
    lat, lon, stations, limit=5, max_distance_km=7.0
):
    found = []

    for station in stations:
        try:
            station_lat = float(station["lat"])
            station_lon = float(station["lon"])

            distance = distance_km(
                lat, lon, station_lat, station_lon
            )

            if distance <= max_distance_km:
                found.append({
                    "id": station["id"],
                    "name": station["name"],
                    "lat": station_lat,
                    "lon": station_lon,
                    "distance_km": round(distance, 2)
                })

        except (KeyError, TypeError, ValueError):
            continue

    return sorted(
        found,
        key=lambda item: item["distance_km"]
    )[:limit]


def nearest_bmtc_stops_to_metro(
    router,
    station,
    limit=2,
    max_distance_km=1.5
):
    found = []

    for stop_id, stop in router.stops.items():
        try:
            lat = float(stop.get("lat"))
            lng = float(stop.get("lng", stop.get("lon")))

            distance = distance_km(
                station["lat"],
                station["lon"],
                lat,
                lng
            )

            if distance <= max_distance_km:
                found.append({
                    "id": stop_id,
                    "name": stop.get("name"),
                    "lat": lat,
                    "lng": lng,
                    "distance_km": round(distance, 2)
                })

        except (TypeError, ValueError):
            continue

    return sorted(
        found,
        key=lambda item: item["distance_km"]
    )[:limit]


def load_metro_stations():
    with open(METRO_DATA, "r", encoding="utf-8") as file:
        data = json.load(file)

    stations_data = data.get("stations", {})

    if isinstance(stations_data, dict):
        return list(stations_data.values())

    if isinstance(stations_data, list):
        return stations_data

    return []
def get_metro_route(origin_id, destination_id):
    payload = {
        "origin": origin_id,
        "destination": destination_id,
        "preference": "fastest"
    }

    try:
        result = subprocess.run(
            "npx tsx src/engine/route-cli.ts",
            input=json.dumps(payload),
            capture_output=True,
            text=True,
            cwd=str(METRO_ROOT),
            shell=True,
            timeout=4
        )

        if result.returncode != 0:
            return None

        response = json.loads(result.stdout)

        if response.get("success"):
            return response.get("route")

        return None

    except (subprocess.TimeoutExpired, json.JSONDecodeError, OSError):
        return None


def _metro_stops(route):
    sequence = route.get("sequence") or []
    names = []

    for item in sequence:
        if isinstance(item, str):
            names.append(item)
        elif isinstance(item, dict):
            name = (
                item.get("name")
                or item.get("stationName")
                or item.get("station")
            )
            if name:
                names.append(name)

    return names


def _bmtc_leg(router, start_stop, end_stop):
    try:
        result = router.plan_journey(
            start_stop["name"],
            end_stop["name"],
            mode="fastest"
        )

        if result and result.get("success"):
            return result

    except Exception:
        pass

    return None


def _bmtc_fare(journey, passenger_count=1):
    fare_engine = get_fare_engine()
    total = 0
    breakdown = []

    for leg in journey.get("legs", []):
        service = str(leg.get("service") or "Ordinary")
        distance = float(leg.get("distance_km") or 0)

        try:
            fare = fare_engine.compute_fare(
                service=service,
                distance_km=distance,
                stages=max(1, math.ceil(distance / 2.0)),
                passenger_count=passenger_count
            )

            amount = fare.get("total_fare")

            if amount is not None:
                total += int(amount)

            breakdown.append({
                "service": service,
                "distance_km": round(distance, 2),
                "fare": amount,
                "schedule": fare.get("schedule_name")
            })

        except Exception:
            continue

    return {
        "amount": total if breakdown else None,
        "currency": "INR",
        "breakdown": breakdown,
        "status": (
            "estimated_from_configured_BMTC_fare_chart"
            if breakdown else "unavailable"
        )
    }


def _walk_connector(start, end):
    straight = distance_km(
        start["lat"], start["lng"],
        end["lat"], end["lng"]
    )
    routed = round(straight * 1.2, 2)

    route = {
        "distance_km": routed,
        "duration_min": round(routed / 4.5 * 60, 1),
        "geometry": [
            [start["lng"], start["lat"]],
            [end["lng"], end["lat"]]
        ],
        "source": "Straight-line walking estimate; not turn-by-turn directions"
    }

    return {
        "mode": "WALK",
        "from": start.get("name", "Start"),
        "to": end.get("name", "End"),
        **route
    }


def _bus_segment(journey, fare):
    return {
        "mode": "BMTC",
        "route_numbers": journey.get("route_numbers", []),
        "boarding_stop": (
            journey.get("boarding_stop") or journey.get("origin")
        ),
        "destination_stop": (
            journey.get("destination_stop") or journey.get("destination")
        ),
        "full_stop_sequence": journey.get("full_stop_sequence", []),
        "legs": journey.get("legs", []),
        "distance_km": journey.get("total_distance_km", 0),
        "duration_min": journey.get("total_duration_min", 0),
        "transfers": journey.get("transfers", 0),
        "fare": fare
    }


def _metro_segment(route, board, alight):
    sequence = _metro_stops(route)

    stop_count = (
        max(0, len(sequence) - 1)
        if sequence
        else max(0, int(route.get("stationCount", 0)) - 1)
    )

    return {
        "mode": "METRO",
        "line": route.get("boardingLine"),
        "final_line": route.get("finalLine"),
        "boarding_station": board["name"],
        "alighting_station": alight["name"],
        "stations": sequence,
        "stop_count": stop_count,
        "line_changes": route.get("lineChanges", 0),
        "distance_km": route.get("totalKm", 0),
        "duration_min": round(
            float(route.get("totalSec", 0)) / 60, 1
        ),
        "fare": {
            "amount": None,
            "currency": "INR",
            "status": "metro_fare_not_configured"
        }
    }


def _make_candidate(name, modes, segments, fare=None):
    duration = sum(
        float(segment.get("duration_min") or 0)
        for segment in segments
    )

    walking_distance = sum(
        float(segment.get("distance_km") or 0)
        for segment in segments
        if segment.get("mode") == "WALK"
    )

    total_distance = sum(
        float(segment.get("distance_km") or 0)
        for segment in segments
    )

    transit_segments = [
        segment for segment in segments
        if segment.get("mode") in ("BMTC", "METRO")
    ]

    transfers = max(0, len(transit_segments) - 1)

    return {
        "name": name,
        "modes": modes,
        "segments": segments,
        "estimated_duration_min": round(duration, 1),
        "total_distance_km": round(total_distance, 2),
        "walking_distance_km": round(walking_distance, 2),
        "transfers": transfers,
        "fare": fare or {
            "amount": None,
            "currency": "INR",
            "status": "unavailable"
        }
    }


def register_multimodal(app, bmtc_router):

    @app.route("/api/multimodal/plan", methods=["POST"])
    def plan_multimodal_trip():

        data = request.get_json(silent=True) or {}
        origin = data.get("origin")
        destinations = data.get("destinations", [])

        if (
            not isinstance(origin, dict)
            or not isinstance(destinations, list)
            or not destinations
        ):
            return jsonify({
                "success": False,
                "error": "Send origin coordinates and at least one destination."
            }), 400

        try:
            current = {
                "name": "Starting location",
                "lat": float(origin["lat"]),
                "lng": float(origin["lng"])
            }
        except (KeyError, TypeError, ValueError):
            return jsonify({
                "success": False,
                "error": "Origin must contain valid lat and lng coordinates."
            }), 400

        try:
            stations = load_metro_stations()
        except (OSError, json.JSONDecodeError):
            return jsonify({
                "success": False,
                "error": "Metro station data could not be loaded."
            }), 503

        stops = [current]

        for destination in destinations:
            try:
                stops.append({
                    "name": str(destination["name"]),
                    "lat": float(destination["lat"]),
                    "lng": float(destination["lng"])
                })
            except (KeyError, TypeError, ValueError):
                return jsonify({
                    "success": False,
                    "error": "Each destination needs name, lat and lng."
                }), 400

        # Automatically arrange destinations by nearest road distance.
        original_destinations = stops[1:]

        ordered_destinations, ordering_details = (
            order_destinations_nearest_first(
                current, original_destinations
            )
        )

        stops = [current] + ordered_destinations

        all_legs = []

        for index in range(len(stops) - 1):
            start = stops[index]
            end = stops[index + 1]
            candidates = []

            # Show standalone walking option only if distance is 5 km or less.
            walk = _route_profile("walking", start, end, 4.5)

            if walk["distance_km"] <= 5.0:
                candidates.append(
                    _make_candidate(
                        "Walk",
                        ["WALK"],
                        [{
                            "mode": "WALK",
                            "from": start["name"],
                            "to": end["name"],
                            **walk
                        }],
                        {
                            "amount": 0,
                            "currency": "INR",
                            "status": "free"
                        }
                    )
                )

            drive = _route_profile("driving", start, end, 25.0)

            candidates.append(
                _make_candidate(
                    "Drive",
                    ["DRIVE"],
                    [{
                        "mode": "DRIVE",
                        "from": start["name"],
                        "to": end["name"],
                        **drive
                    }],
                    {
                        "amount": None,
                        "currency": "INR",
                        "status": "fuel_and_tolls_not_estimated"
                    }
                )
            )

            start_buses = nearest_bmtc_stops(
                bmtc_router, start["lat"], start["lng"]
            )
            end_buses = nearest_bmtc_stops(
                bmtc_router, end["lat"], end["lng"]
            )

            start_metros = nearest_metro_stations(
                start["lat"], start["lng"], stations
            )
            end_metros = nearest_metro_stations(
                end["lat"], end["lng"], stations
            )

            bus_options = []

            for start_bus in start_buses[:1]:
                for end_bus in end_buses[:1]:

                    journey = _bmtc_leg(
                        bmtc_router, start_bus, end_bus
                    )

                    if not journey:
                        continue

                    access = _walk_connector(
                        start,
                        {
                            "name": start_bus["name"],
                            "lat": start_bus["lat"],
                            "lng": start_bus["lng"]
                        }
                    )

                    egress = _walk_connector(
                        {
                            "name": end_bus["name"],
                            "lat": end_bus["lat"],
                            "lng": end_bus["lng"]
                        },
                        end
                    )

                    fare = _bmtc_fare(journey)

                    bus_options.append(
                        _make_candidate(
                            "Direct BMTC",
                            ["WALK", "BMTC", "WALK"],
                            [
                                access,
                                _bus_segment(journey, fare),
                                egress
                            ],
                            fare
                        )
                    )

            if bus_options:
                candidates.append(
                    min(
                        bus_options,
                        key=lambda item: item["estimated_duration_min"]
                    )
                )

            metro_options = []

            for start_metro in start_metros[:1]:
                for end_metro in end_metros[:1]:

                    if start_metro["id"] == end_metro["id"]:
                        continue

                    route = get_metro_route(
                        start_metro["id"], end_metro["id"]
                    )

                    if not route:
                        continue

                    access = _walk_connector(
                        start,
                        {
                            "name": start_metro["name"],
                            "lat": start_metro["lat"],
                            "lng": start_metro["lon"]
                        }
                    )

                    egress = _walk_connector(
                        {
                            "name": end_metro["name"],
                            "lat": end_metro["lat"],
                            "lng": end_metro["lon"]
                        },
                        end
                    )

                    metro_options.append(
                        _make_candidate(
                            "Direct Metro",
                            ["WALK", "METRO", "WALK"],
                            [
                                access,
                                _metro_segment(
                                    route, start_metro, end_metro
                                ),
                                egress
                            ]
                        )
                    )

            if metro_options:
                candidates.append(
                    min(
                        metro_options,
                        key=lambda item: item["estimated_duration_min"]
                    )
                )

            # ==========================================
            # COMBINED BMTC + METRO ROUTES
            # ==========================================

            combined_bus_metro = []
            combined_metro_bus = []

            # ------------------------------------------
            # A. BMTC FIRST, THEN METRO
            # ------------------------------------------

            if end_metros and start_buses:
                destination_metro = end_metros[0]

                transfer_stations = nearest_metro_stations(
                    end["lat"],
                    end["lng"],
                    stations,
                    limit=5,
                    max_distance_km=7.0
                )

                for transfer_station in transfer_stations:
                    if transfer_station["id"] == destination_metro["id"]:
                        continue

                    transfer_bus_stops = nearest_bmtc_stops_to_metro(
                        bmtc_router,
                        transfer_station,
                        limit=2
                    )

                    if not transfer_bus_stops:
                        continue

                    metro_route = get_metro_route(
                        transfer_station["id"],
                        destination_metro["id"]
                    )
                    if not metro_route:
                        continue

                    for start_bus in start_buses[:2]:
                        for transfer_bus in transfer_bus_stops:

                            bus_journey = _bmtc_leg(
                                bmtc_router,
                                start_bus,
                                transfer_bus
                            )

                            if not bus_journey:
                                continue

                            bus_fare = _bmtc_fare(bus_journey)

                            access = _walk_connector(
                                start,
                                start_bus
                            )

                            interchange_walk = _walk_connector(
                                transfer_bus,
                                {
                                    "name": transfer_station["name"],
                                    "lat": transfer_station["lat"],
                                    "lng": transfer_station["lon"]
                                }
                            )

                            metro_segment = _metro_segment(
                                metro_route,
                                transfer_station,
                                destination_metro
                            )

                            egress = _walk_connector(
                                {
                                    "name": destination_metro["name"],
                                    "lat": destination_metro["lat"],
                                    "lng": destination_metro["lon"]
                                },
                                end
                            )

                            combined_bus_metro.append(
                                _make_candidate(
                                    "BMTC + Metro",
                                    ["WALK", "BMTC", "WALK", "METRO", "WALK"],
                                    [
                                        access,
                                        _bus_segment(bus_journey, bus_fare),
                                        interchange_walk,
                                        metro_segment,
                                        egress
                                    ],
                                    {
                                        "amount": None,
                                        "currency": "INR",
                                        "status": "total_unavailable_metro_fare_unknown",
                                        "known_bmtc_amount": bus_fare.get("amount")
                                    }
                                )
                            )

            # ------------------------------------------
            # B. METRO FIRST, THEN BMTC
            # ------------------------------------------

            if start_metros and end_buses:
                origin_metro = start_metros[0]

                transfer_stations = nearest_metro_stations(
                    start["lat"],
                    start["lng"],
                    stations,
                    limit=5,
                    max_distance_km=7.0
                )

                for transfer_station in transfer_stations:
                    if transfer_station["id"] == origin_metro["id"]:
                        continue

                    transfer_bus_stops = nearest_bmtc_stops_to_metro(
                        bmtc_router,
                        transfer_station,
                        limit=2
                    )

                    if not transfer_bus_stops:
                        continue

                    metro_route = get_metro_route(
                        origin_metro["id"],
                        transfer_station["id"]
                    )

                    if not metro_route:
                        continue

                    for transfer_bus in transfer_bus_stops:
                        for end_bus in end_buses[:2]:

                            bus_journey = _bmtc_leg(
                                bmtc_router,
                                transfer_bus,
                                end_bus
                            )

                            if not bus_journey:
                                continue

                            bus_fare = _bmtc_fare(bus_journey)

                            access = _walk_connector(
                                start,
                                {
                                    "name": origin_metro["name"],
                                    "lat": origin_metro["lat"],
                                    "lng": origin_metro["lon"]
                                }
                            )

                            metro_segment = _metro_segment(
                                metro_route,
                                origin_metro,
                                transfer_station
                            )

                            interchange_walk = _walk_connector(
                                {
                                    "name": transfer_station["name"],
                                    "lat": transfer_station["lat"],
                                    "lng": transfer_station["lon"]
                                },
                                transfer_bus
                            )

                            egress = _walk_connector(
                                end_bus,
                                end
                            )

                            combined_metro_bus.append(
                                _make_candidate(
                                    "Metro + BMTC",
                                    ["WALK", "METRO", "WALK", "BMTC", "WALK"],
                                    [
                                        access,
                                        metro_segment,
                                        interchange_walk,
                                        _bus_segment(bus_journey, bus_fare),
                                        egress
                                    ],
                                    {
                                        "amount": None,
                                        "currency": "INR",
                                        "status": "total_unavailable_metro_fare_unknown",
                                        "known_bmtc_amount": bus_fare.get("amount")
                                    }
                                )
                            )

            # ==========================================
            # ROUTE COMPARISON: BMTC + METRO + COMBINED
            # ==========================================

            if combined_bus_metro:
                candidates.append(
                    min(
                        combined_bus_metro,
                        key=lambda item: item["estimated_duration_min"]
                    )
                )

            if combined_metro_bus:
                candidates.append(
                    min(
                        combined_metro_bus,
                        key=lambda item: item["estimated_duration_min"]
                    )
                )

            candidates.sort(
                key=lambda item: item["estimated_duration_min"]
            )

            # Only compare public transport routes in the comparison summary.
            # Walk and Drive remain available in the route cards.
            transit_candidates = [
                item for item in candidates
                if any(
                    mode in ("BMTC", "METRO")
                    for mode in item.get("modes", [])
                )
            ]

            # If no public transport option was found, use available routes.
            comparison_candidates = (
                transit_candidates
                if transit_candidates
                else candidates
            )

            # FASTEST
            fastest = min(
                comparison_candidates,
                key=lambda item: item["estimated_duration_min"]
            )

            # CHEAPEST
            priced_candidates = [
                item for item in comparison_candidates
                if item.get("fare", {}).get("amount") is not None
            ]

            cheapest = (
                min(
                    priced_candidates,
                    key=lambda item: item["fare"]["amount"]
                )
                if priced_candidates
                else None
            )

            # LEAST WALKING
            least_walking = min(
                comparison_candidates,
                key=lambda item: item.get("walking_distance_km", float("inf"))
            )

            # FEWEST TRANSFERS
            fewest_transfers = min(
                comparison_candidates,
                key=lambda item: item.get("transfers", float("inf"))
            )
            # RECOMMENDED
            recommended = fastest

            if (
                cheapest
                and cheapest["estimated_duration_min"]
                <= fastest["estimated_duration_min"] * 1.25
            ):
                recommended = cheapest

            recommendation_reason = (
                "Lowest known fare among public transport options "
                "within 25% of the fastest estimated journey."
                if recommended is not fastest
                else "Fastest available public transport journey "
                     "among the calculated options."
            )
            all_legs.append({
                "from": start["name"],
                "to": end["name"],
                "from_coordinates": {
                    "lat": start["lat"],
                    "lng": start["lng"]
                },
                "to_coordinates": {
                    "lat": end["lat"],
                    "lng": end["lng"]
                },
                "options": candidates,
                "comparison": {
                    "fastest": fastest,
                    "cheapest": cheapest,
                    "least_walking": least_walking,
                    "fewest_transfers": fewest_transfers,
                    "recommended": recommended,
                    "recommendation_reason": (
                        "Lowest known fare within 25% of the fastest "
                        "estimated journey."
                        if recommended is not fastest
                        else "Fastest estimated journey among calculated options."
                    )
                }
            })

        return jsonify({
            "success": True,
            "itinerary_order": [
                stop["name"] for stop in stops[1:]
            ],
            "ordering_details": ordering_details,
            "message": (
                "Journey alternatives calculated. "
                "Times and fares are estimates where indicated."
            ),
            "legs": all_legs,
            "limitations": [
                "Walking and driving routes may use fallback estimates.",
                "Driving time does not include live traffic, parking or tolls.",
                "BMTC fares use the configured fare chart.",
                "Metro fare is unavailable because no verified Metro fare calculator is connected.",
                "Live departures and service times are not included.",
                "Combined BMTC and Metro options are calculated using a limited nearest-transfer search to reduce delays."
            ]
        })
