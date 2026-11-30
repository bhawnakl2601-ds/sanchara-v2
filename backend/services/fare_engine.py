import uuid
import datetime
from typing import Dict, Any, Optional

class FareEngine:
    """
    Official BMTC fare engine implementing verified government-notified fare charts:
    1. Ordinary Services (W.E.F. 26-05-2020)
    2. Vajra Services AC Volvo (W.E.F. 05-01-2023, GST included)
    3. Vayu Vajra Airport Services (W.E.F. 08-08-2020, GST included)
    4. Mofussil Sub-Urban Services (W.E.F. 25/26-02-2020)
    5. NICE Road Express Services (W.E.F. 06-09-2023)
    """

    @staticmethod
    def calculate_ordinary_fare(stages: int, concession: str = "General") -> int:
        """
        BMTC Ordinary Service Fare Chart (w.e.f. 26-05-2020)
        Stages:
          Stage 1 (2.0 km): Adult 5, Child 5, Senior 5
          Stage 2 (4.0 km): Adult 10, Child 5, Senior 10
          Stage 3 (6.0 km): Adult 15, Child 10, Senior 10
          Stages 4-7 (8.0-14.0 km): Adult 20, Child 10, Senior 15
          Stages 8-20 (16.0-40.0 km): Adult 25, Child 15, Senior 20
          Stages 21+ (42.0-60.0 km): Adult 30, Child 15, Senior 25
        """
        stages = max(1, int(stages))
        if stages == 1:
            adult, child, senior = 5, 5, 5
        elif stages == 2:
            adult, child, senior = 10, 5, 10
        elif stages == 3:
            adult, child, senior = 15, 10, 10
        elif stages <= 7:
            adult, child, senior = 20, 10, 15
        elif stages <= 20:
            adult, child, senior = 25, 15, 20
        else:
            adult, child, senior = 30, 15, 25

        if concession == "Child":
            return child
        elif concession == "Senior":
            return senior
        elif concession == "Student":
            return 0  # Free with Student Pass
        return adult

    @staticmethod
    def calculate_vajra_fare(stages: int, concession: str = "General") -> int:
        """
        Vajra AC Volvo Services Fare Chart (w.e.f. 05-01-2023, Fares including GST)
        Stages:
          Stage 1 (2.0 km): Adult 10, Child 5, Senior 10
          Stage 2 (4.0 km): Adult 15, Child 10, Senior 15
          Stage 3 (6.0 km): Adult 20, Child 10, Senior 15
          Stages 4-5 (8.0-10.0 km): Adult 25, Child 15, Senior 20
          Stages 6-7 (12.0-14.0 km): Adult 30, Child 15, Senior 25
          Stages 8-10 (16.0-20.0 km): Adult 35, Child 20, Senior 30
          Stages 11-13 (22.0-26.0 km): Adult 40, Child 20, Senior 30
          Stages 14-16 (28.0-32.0 km): Adult 45, Child 25, Senior 35
          Stages 17-20 (34.0-40.0 km): Adult 50, Child 25, Senior 40
          Stages 21-25 (42.0-50.0 km): Adult 55, Child 30, Senior 45
          Stages 26+ (52.0-60.0 km): Adult 60, Child 30, Senior 45
        """
        stages = max(1, int(stages))
        if stages == 1:
            adult, child, senior = 10, 5, 10
        elif stages == 2:
            adult, child, senior = 15, 10, 15
        elif stages == 3:
            adult, child, senior = 20, 10, 15
        elif stages <= 5:
            adult, child, senior = 25, 15, 20
        elif stages <= 7:
            adult, child, senior = 30, 15, 25
        elif stages <= 10:
            adult, child, senior = 35, 20, 30
        elif stages <= 13:
            adult, child, senior = 40, 20, 30
        elif stages <= 16:
            adult, child, senior = 45, 25, 35
        elif stages <= 20:
            adult, child, senior = 50, 25, 40
        elif stages <= 25:
            adult, child, senior = 55, 30, 45
        else:
            adult, child, senior = 60, 30, 45

        if concession == "Child":
            return child
        elif concession == "Senior":
            return senior
        elif concession == "Student":
            return max(5, int(round(adult * 0.5)))
        return adult

    @staticmethod
    def calculate_vayu_vajra_fare(stages: int, distance_km: float = 0.0) -> int:
        """
        Vayu Vajra (Airport Services) Fare Chart (w.e.f. 08-08-2020, Fares including GST)
        Stages:
          Stage 1 (2 km): 20
          Stage 2 (4 km): 30
          Stage 3 (6 km): 40
          Stage 4 (8 km): 50
          Stage 5 (10 km): 60
          Stages 6-7 (12-14 km): 70
          Stages 8-10 (16-20 km): 80
          Stages 11-13 (22-26 km): 90
          Stages 14-16 (28-32 km): 105
          Stages 17-19 (34-38 km): 120
          Stages 20-22 (40-44 km): 130
          Stage 23 (46 km): 140
          Stages 24-25 (48-50 km): 150
          Long-haul Airport Terminus (> 50 km): 200 - 320
        """
        stages = max(1, int(stages))
        if stages == 1:
            return 20
        elif stages == 2:
            return 30
        elif stages == 3:
            return 40
        elif stages == 4:
            return 50
        elif stages == 5:
            return 60
        elif stages <= 7:
            return 70
        elif stages <= 10:
            return 80
        elif stages <= 13:
            return 90
        elif stages <= 16:
            return 105
        elif stages <= 19:
            return 120
        elif stages <= 22:
            return 130
        elif stages == 23:
            return 140
        elif stages <= 25:
            return 150
        else:
            if distance_km > 65.0:
                return 300
            elif distance_km > 55.0:
                return 250
            return 200

    @staticmethod
    def calculate_mofussil_fare(stages: int, concession: str = "General") -> int:
        """
        BMTC Mofussil Service Fare Chart (w.e.f. 25/26-02-2020)
        """
        table = {
            1: (10, 5, 8),
            2: (15, 8, 11),
            3: (25, 13, 19),
            4: (28, 14, 21),
            5: (30, 15, 23),
            6: (33, 17, 25),
            7: (36, 18, 27),
            8: (40, 20, 30),
            9: (44, 22, 33),
            10: (46, 23, 35),
            11: (47, 24, 35),
            12: (48, 24, 36),
            13: (50, 25, 38),
            14: (53, 27, 40),
            15: (55, 28, 41),
            16: (56, 28, 42),
            17: (58, 29, 44),
            18: (63, 32, 47),
            19: (64, 32, 48),
            20: (65, 33, 49)
        }
        st = max(1, min(20, int(stages)))
        adult, child, senior = table.get(st, (65, 33, 49))

        if concession == "Child":
            return child
        elif concession == "Senior":
            return senior
        elif concession == "Student":
            return 0
        return adult

    @staticmethod
    def calculate_nice_road_fare(stages: int, concession: str = "General") -> int:
        """
        NICE Road Services Fare Chart (w.e.f. 06-09-2023)
        """
        stages = max(1, int(stages))
        if stages == 1:
            adult, child, senior = 5, 5, 5
        elif stages == 2:
            adult, child, senior = 10, 5, 10
        elif stages == 3:
            adult, child, senior = 15, 10, 10
        elif stages <= 6:
            adult, child, senior = 20, 10, 15
        elif stages <= 8:
            adult, child, senior = 25, 15, 20
        elif stages <= 18:
            adult, child, senior = 30, 15, 25
        elif stages <= 26:
            adult, child, senior = 35, 20, 25
        else:
            adult, child, senior = 40, 20, 30

        if concession == "Child":
            return child
        elif concession == "Senior":
            return senior
        elif concession == "Student":
            return 0
        return adult

    def compute_fare(
        self,
        service: str,
        distance_km: float,
        stages: Optional[int] = None,
        passenger_count: int = 1,
        concession: str = "General", # "General", "Senior", "Child", "Student", "DailyPass"
        include_gst: bool = True
    ) -> Dict[str, Any]:
        """Compute fare breakdown according to verified official BMTC charts."""
        if stages is None or stages <= 0:
            # Official BMTC stage is approx 2.0 km
            stages = max(1, int(round(distance_km / 2.0)))

        svc_clean = service.strip()
        is_ac = "Vajra" in svc_clean or "AC" in svc_clean

        schedule_name = "BMTC Ordinary City Service"

        if concession == "DailyPass":
            pass_price = 120 if is_ac else 70
            return {
                "service": service,
                "schedule_name": schedule_name,
                "stages": stages,
                "distance_km": round(distance_km, 2),
                "passenger_count": passenger_count,
                "concession_type": "DailyPass",
                "concession_desc": "Daily Transit Pass",
                "base_unit_fare": pass_price,
                "unit_discount": 0.0,
                "gst_unit": 0.0,
                "final_unit_fare": pass_price,
                "total_fare": pass_price * passenger_count,
                "pass_type": "Vajra Gold Pass (₹120)" if is_ac else "Ordinary Daily Pass (₹70)",
                "validity": "Full Day until 23:59 IST"
            }

        # Calculate standard adult base fare and final unit fare based on concession
        if "Vayu Vajra" in svc_clean or "Airport" in svc_clean:
            schedule_name = "Vayu Vajra (KIA Airport Express)"
            base_adult = self.calculate_vayu_vajra_fare(stages, distance_km)
            final_unit = base_adult
            if concession == "Child":
                final_unit = max(10, int(round(base_adult * 0.5)))
            elif concession == "Student":
                final_unit = max(10, int(round(base_adult * 0.5)))
        elif "Vajra" in svc_clean or "Volvo" in svc_clean:
            schedule_name = "Vajra AC Volvo City Service"
            base_adult = self.calculate_vajra_fare(stages, "General")
            final_unit = self.calculate_vajra_fare(stages, concession)
        elif "NICE" in svc_clean:
            schedule_name = "NICE Road Express Service"
            base_adult = self.calculate_nice_road_fare(stages, "General")
            final_unit = self.calculate_nice_road_fare(stages, concession)
        elif "Mofussil" in svc_clean:
            schedule_name = "BMTC Mofussil Sub-Urban Schedule"
            base_adult = self.calculate_mofussil_fare(stages, "General")
            final_unit = self.calculate_mofussil_fare(stages, concession)
        else:
            schedule_name = "BMTC Ordinary City Service"
            base_adult = self.calculate_ordinary_fare(stages, "General")
            final_unit = self.calculate_ordinary_fare(stages, concession)

        unit_discount = max(0, base_adult - final_unit)
        total_fare = final_unit * passenger_count

        concession_desc = "Standard Adult Tariff"
        if concession == "Child":
            concession_desc = "Child Fare (Official Concession Table)"
        elif concession == "Senior":
            concession_desc = "Senior Citizen (Official Concession Table)"
        elif concession == "Student":
            concession_desc = "Student Transit Pass (Free Ordinary / 50% AC)"

        return {
            "service": service,
            "schedule_name": schedule_name,
            "stages": stages,
            "distance_km": round(distance_km, 2),
            "base_unit_fare": base_adult,
            "concession_type": concession,
            "concession_desc": concession_desc,
            "unit_discount": unit_discount,
            "gst_unit": 0.0, # Notified fares in official BMTC schedule already include GST
            "final_unit_fare": final_unit,
            "passenger_count": passenger_count,
            "total_fare": total_fare,
            "smart_card_saving": round(total_fare * 0.05, 2)
        }

    def generate_simulated_ticket(
        self,
        origin: str,
        destination: str,
        routes: list,
        service: str,
        total_fare: int,
        passenger_count: int = 1,
        payment_method: str = "UPI"
    ) -> Dict[str, Any]:
        """Generate simulated digital m-Ticket with QR data and verification token."""
        ticket_id = f"BMTC-{datetime.datetime.now().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
        now = datetime.datetime.now()
        expiry = now + datetime.timedelta(hours=2)

        return {
            "ticket_id": ticket_id,
            "issued_at": now.strftime("%d %b %Y, %I:%M %p"),
            "valid_until": expiry.strftime("%d %b %Y, %I:%M %p"),
            "status": "ACTIVE / VALID",
            "origin": origin,
            "destination": destination,
            "routes": routes,
            "service": service,
            "passenger_count": passenger_count,
            "fare_paid": total_fare,
            "payment_method": payment_method,
            "transaction_ref": f"TXN-SIM-{uuid.uuid4().hex[:8].upper()}",
            "qr_payload": f"SANCHARA|BMTC|{ticket_id}|{routes}|{total_fare}|{expiry.isoformat()}"
        }

# Global singleton
_fare_engine_instance = None
def get_fare_engine() -> FareEngine:
    global _fare_engine_instance
    if _fare_engine_instance is None:
        _fare_engine_instance = FareEngine()
    return _fare_engine_instance
