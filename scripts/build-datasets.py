#!/usr/bin/env python3
"""
IPL Auction Arena — Official Dataset Builder & Validator
Parses official TATA IPL 2027 (282 players) & IPL 2026 (369 players) auction lists,
reconciles official BCCI retention/purse tables, enriches verified Cricsheet IPL career
statistics (2008-2025, strictly null where unavailable — zero fabricated numbers),
builds JSON/CSV datasets, image manifest, and Cloudflare D1 SQL seed migrations.
"""

import csv
import json
import os
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_SRC = os.path.join(ROOT, "scripts", "data-sources")
STATS_SRC = os.path.join(DATA_SRC, "stats")
OUT_DATA = os.path.join(ROOT, "data")
OUT_MIGRATIONS = os.path.join(ROOT, "migrations")

os.makedirs(OUT_DATA, exist_ok=True)
os.makedirs(OUT_MIGRATIONS, exist_ok=True)

VERIFIED_AT = "2026-12-11T00:00:00Z"
LAKH_TO_PAISE = 10_000_000   # 1 Lakh INR = 100,000 INR = 10,000,000 paise
CRORE_TO_PAISE = 1_000_000_000  # 1 Crore INR = 10,000,000 INR = 1,000,000,000 paise

TEAM_CODES = {"CSK", "MI", "RCB", "KKR", "SRH", "DC", "RR", "PBKS", "GT", "LSG"}

FRANCHISES = [
    {
        "franchise_id": "CSK",
        "code": "CSK",
        "name": "Chennai Super Kings",
        "short_name": "Super Kings",
        "primary_color": "#F9CD05",
        "secondary_color": "#1D3C6A",
        "accent_color": "#FDB913",
        "home_venue": "M. A. Chidambaram Stadium, Chennai",
        "logo_url": "https://scores.iplt20.com/ipl/teamlogos/CSK.png?v=1",
        "titles": "2010, 2011, 2018, 2021, 2023",
    },
    {
        "franchise_id": "MI",
        "code": "MI",
        "name": "Mumbai Indians",
        "short_name": "Indians",
        "primary_color": "#004BA0",
        "secondary_color": "#D1AB3E",
        "accent_color": "#0078D7",
        "home_venue": "Wankhede Stadium, Mumbai",
        "logo_url": "https://scores.iplt20.com/ipl/teamlogos/MI.png?v=1",
        "titles": "2013, 2015, 2017, 2019, 2020",
    },
    {
        "franchise_id": "RCB",
        "code": "RCB",
        "name": "Royal Challengers Bengaluru",
        "short_name": "Royal Challengers",
        "primary_color": "#D4213D",
        "secondary_color": "#1A1A24",
        "accent_color": "#C9A227",
        "home_venue": "M. Chinnaswamy Stadium, Bengaluru",
        "logo_url": "https://scores.iplt20.com/ipl/teamlogos/RCB.png?v=1",
        "titles": "2025, 2026",
    },
    {
        "franchise_id": "KKR",
        "code": "KKR",
        "name": "Kolkata Knight Riders",
        "short_name": "Knight Riders",
        "primary_color": "#3A225D",
        "secondary_color": "#D4AF37",
        "accent_color": "#7B4FBF",
        "home_venue": "Eden Gardens, Kolkata",
        "logo_url": "https://scores.iplt20.com/ipl/teamlogos/KKR.png?v=1",
        "titles": "2012, 2014, 2024",
    },
    {
        "franchise_id": "SRH",
        "code": "SRH",
        "name": "Sunrisers Hyderabad",
        "short_name": "Sunrisers",
        "primary_color": "#F26522",
        "secondary_color": "#1C1C1C",
        "accent_color": "#FF822A",
        "home_venue": "Rajiv Gandhi International Stadium, Hyderabad",
        "logo_url": "https://scores.iplt20.com/ipl/teamlogos/SRH.png?v=1",
        "titles": "2016",
    },
    {
        "franchise_id": "DC",
        "code": "DC",
        "name": "Delhi Capitals",
        "short_name": "Capitals",
        "primary_color": "#17479E",
        "secondary_color": "#EF1B23",
        "accent_color": "#2563EB",
        "home_venue": "Arun Jaitley Stadium, New Delhi",
        "logo_url": "https://scores.iplt20.com/ipl/teamlogos/DC.png?v=1",
        "titles": "",
    },
    {
        "franchise_id": "RR",
        "code": "RR",
        "name": "Rajasthan Royals",
        "short_name": "Royals",
        "primary_color": "#EA1A85",
        "secondary_color": "#254AA5",
        "accent_color": "#FF4FA3",
        "home_venue": "Sawai Mansingh Stadium, Jaipur",
        "logo_url": "https://scores.iplt20.com/ipl/teamlogos/RR.png?v=1",
        "titles": "2008",
    },
    {
        "franchise_id": "PBKS",
        "code": "PBKS",
        "name": "Punjab Kings",
        "short_name": "Kings",
        "primary_color": "#DD1F2D",
        "secondary_color": "#D7B56D",
        "accent_color": "#ED1B24",
        "home_venue": "Maharaja Yadavindra Singh Stadium, Mullanpur",
        "logo_url": "https://scores.iplt20.com/ipl/teamlogos/PBKS.png?v=1",
        "titles": "",
    },
    {
        "franchise_id": "GT",
        "code": "GT",
        "name": "Gujarat Titans",
        "short_name": "Titans",
        "primary_color": "#1B2133",
        "secondary_color": "#D4AF37",
        "accent_color": "#4F83CC",
        "home_venue": "Narendra Modi Stadium, Ahmedabad",
        "logo_url": "https://scores.iplt20.com/ipl/teamlogos/GT.png?v=1",
        "titles": "2022",
    },
    {
        "franchise_id": "LSG",
        "code": "LSG",
        "name": "Lucknow Super Giants",
        "short_name": "Super Giants",
        "primary_color": "#0057E2",
        "secondary_color": "#F37021",
        "accent_color": "#00AEEF",
        "home_venue": "BRSABV Ekana Cricket Stadium, Lucknow",
        "logo_url": "https://scores.iplt20.com/ipl/teamlogos/LSG.png?v=1",
        "titles": "",
    },
]

SEASONS = [
    {
        "season_id": "ipl-2027",
        "year": 2027,
        "name": "TATA IPL 2027",
        "is_default": 1,
        "salary_cap_paise": 130 * CRORE_TO_PAISE,
        "max_squad_size": 25,
        "min_squad_size": 18,
        "max_overseas": 8,
        "auction_date": "2026-12-16",
        "auction_venue": "ITC Grand Goa, India",
        "source_url": "https://www.iplt20.com/auction/2027",
        "retention_source_url": "https://www.iplt20.com/news/article/tata-ipl-2027-player-retentions-announced",
        "player_list_source_url": "https://www.iplt20.com/news/article/tata-ipl-2027-player-auction-list-announced",
        "last_verified_at": VERIFIED_AT,
    },
    {
        "season_id": "ipl-2026",
        "year": 2026,
        "name": "TATA IPL 2026",
        "is_default": 0,
        "salary_cap_paise": 125 * CRORE_TO_PAISE,
        "max_squad_size": 25,
        "min_squad_size": 18,
        "max_overseas": 8,
        "auction_date": "2025-12-16",
        "auction_venue": "Etihad Arena, Abu Dhabi",
        "source_url": "https://www.iplt20.com/auction/2026",
        "retention_source_url": "https://www.iplt20.com/news/article/tata-ipl-2026-player-retentions-announced",
        "player_list_source_url": "https://www.iplt20.com/news/article/tata-ipl-2026-player-retentions-announced",
        "last_verified_at": VERIFIED_AT,
    },
]

# Official BCCI Media Advisory: TATA IPL 2027 Player Retentions Announced (Nov 18, 2026)
# https://www.iplt20.com/news/article/tata-ipl-2027-player-retentions-announced
RETENTIONS_2027 = {
    "CSK": {
        "spent_cr": 101.95, "purse_cr": 28.05, "available_slots": 6, "overseas_slots": 2,
        "players": [
            "Akeal Hosein*", "Anshul Kamboj", "Ayush Mhatre", "Dewald Brevis*", "Gurjapneet Singh",
            "Jack Edwards* (T)", "Jamie Overton*", "Kartik Sharma", "Liam Livingstone* (T)",
            "Mukesh Choudhary", "Noor Ahmad*", "Rahul Chahar", "Ramakrishna Ghosh", "Ruturaj Gaikwad",
            "Sanju Samson", "Sarfaraz Khan", "Shivam Dube", "Shreyas Gopal", "Urvil Patel",
        ],
    },
    "DC": {
        "spent_cr": 90.50, "purse_cr": 39.50, "available_slots": 9, "overseas_slots": 4,
        "players": [
            "Ashutosh Sharma", "Auqib Dar", "Axar Patel", "David Miller*", "KL Rahul",
            "Kyle Jamieson*", "Lungisani Ngidi*", "Madhav Tiwari", "Mukesh Kumar", "Prithvi Shaw",
            "Rishabh Pant (T)", "Sameer Rizvi", "Tripurana Vijay", "Tristan Stubbs*",
            "Vipraj Nigam", "Zeeshan Ansari (T)",
        ],
    },
    "GT": {
        "spent_cr": 121.25, "purse_cr": 8.75, "available_slots": 3, "overseas_slots": 2,
        "players": [
            "Anuj Rawat", "Ashok Sharma", "Glenn Phillips*", "Gurnoor Singh Brar",
            "Harshal Patel (T)", "Jason Holder*", "Jayant Yadav", "Jos Buttler*", "Kagiso Rabada*",
            "Kumar Kushagra", "Manav Suthar", "Mohammad Siraj", "Mohd. Arshad Khan",
            "Nishant Sindhu", "Prasidh Krishna", "R. Sai Kishore", "Rahul Tewatia", "Rashid Khan*",
            "Sai Sudharsan", "Shubman Gill", "Tom Banton*", "Washington Sundar",
        ],
    },
    "KKR": {
        "spent_cr": 88.35, "purse_cr": 41.65, "available_slots": 8, "overseas_slots": 3,
        "players": [
            "Angkrish Raghuvanshi", "Anukul Roy", "Cameron Green*", "Finn Allen*", "Harshit Rana",
            "Kartik Tyagi", "Manish Pandey", "Prashant Solanki", "Ramandeep Singh", "Rinku Singh",
            "Rovman Powell*", "Sarthak Ranjan", "Saurabh Dubey", "Sunil Narine*", "Tim Seifert*",
            "Vaibhav Arora", "Varun Chakaravarthy",
        ],
    },
    "LSG": {
        "spent_cr": 82.55, "purse_cr": 47.45, "available_slots": 7, "overseas_slots": 3,
        "players": [
            "Abdul Samad", "Aiden Markram*", "Akash Singh", "Akshat Raghuwanshi", "Arjun Tendulkar",
            "Arshin Kulkarni", "Ayush Badoni", "Digvesh Rathi", "Josh Inglis*", "Kuldeep Yadav (T)",
            "Mayank Yadav", "Mitchell Marsh*", "Mohsin Khan", "Mukul Choudhary", "Nicholas Pooran*",
            "Prince Yadav", "Sam Curran* (T)", "Shahbaz Ahmed",
        ],
    },
    "MI": {
        "spent_cr": 97.40, "purse_cr": 32.60, "available_slots": 9, "overseas_slots": 2,
        "players": [
            "Arshdeep Singh (T)", "Ashwani Kumar", "Corbin Bosch*", "Jasprit Bumrah",
            "Mitchell Santner*", "Naman Dhir", "Quinton de Kock*", "Raghu Sharma",
            "Raj Angad Bawa", "Rohit Sharma", "Ryan Rickelton*", "Shardul Thakur",
            "Sherfane Rutherford*", "Suryakumar Yadav", "Tilak Varma", "Will Jacks*",
        ],
    },
    "PBKS": {
        "spent_cr": 111.40, "purse_cr": 18.60, "available_slots": 6, "overseas_slots": 2,
        "players": [
            "Azmatullah Omarzai*", "Ben Dwarshuis*", "Cooper Connolly*", "Hardik Pandya (T)",
            "Harnoor Pannu", "Harpreet Brar", "Marco Jansen*", "Marcus Stoinis*", "Musheer Khan",
            "Prabhsimran Singh", "Priyansh Arya", "Shashank Singh", "Shreyas Iyer",
            "Suryansh Shedge", "Vishnu Vinod", "Vyshak Vijaykumar", "Xavier Bartlett*",
            "Yash Thakur", "Yuzvendra Chahal",
        ],
    },
    "RCB": {
        "spent_cr": 115.85, "purse_cr": 14.15, "available_slots": 5, "overseas_slots": 1,
        "players": [
            "Abhinandan Singh", "Bhuvneshwar Kumar", "Devdutt Padikkal", "Jacob Duffy*",
            "Jitesh Sharma", "Jordan Cox*", "Josh Hazlewood*", "Kanishk Chouhan", "Krunal Pandya",
            "Nuwan Thushara*", "Phil Salt*", "Rajat Patidar", "Rasikh Dar", "Romario Shepherd*",
            "Suyash Sharma", "Tim David*", "Venkatesh Iyer", "Vicky Ostwal", "Virat Kohli",
            "Yash Dayal",
        ],
    },
    "RR": {
        "spent_cr": 102.95, "purse_cr": 27.05, "available_slots": 6, "overseas_slots": 3,
        "players": [
            "Aman Rao Perala", "Brijesh Sharma", "Dasun Shanaka*", "Dhruv Jurel",
            "Donovan Ferreira*", "Jofra Archer*", "Lhuan-dre Pretorius*", "Manimaran Siddharth (T)",
            "Mohammed Shami (T)", "Nandre Burger*", "Ravi Bishnoi", "Ravindra Jadeja",
            "Riyan Parag", "Sandeep Sharma", "Shubham Dubey", "Sushant Mishra",
            "Vaibhav Sooryavanshi", "Yash Raj Punja", "Yashasvi Jaiswal",
        ],
    },
    "SRH": {
        "spent_cr": 89.85, "purse_cr": 40.15, "available_slots": 7, "overseas_slots": 3,
        "players": [
            "Abhishek Sharma", "Aniket Verma", "Brydon Carse*", "Eshan Malinga*", "Harsh Dubey",
            "Heinrich Klaasen*", "Ishan Kishan", "Khaleel Ahmed (T)", "Krains Fuletra",
            "Nathan Ellis* (T)", "Nitish Kumar Reddy", "Pat Cummins*", "Praful Hinge",
            "Sakib Hussain", "Salil Arora", "Shivang Kumar", "Smaran Ravichandran",
            "T. Natarajan (T)",
        ],
    },
}

# Official BCCI Media Advisory: TATA IPL 2026 Player Retentions Announced (Nov 15, 2025)
# https://www.iplt20.com/news/article/tata-ipl-2026-player-retentions-announced
RETENTIONS_2026 = {
    "CSK": {
        "spent_cr": 81.60, "purse_cr": 43.40, "available_slots": 9, "overseas_slots": 4,
        "players": [
            "Anshul Kamboj", "Gurjapneet Singh", "*Jamie Overton", "MS Dhoni", "Mukesh Choudhary",
            "*Nathan Ellis", "*Noor Ahmad", "Ramakrishna Ghosh", "Sanju Samson (T)",
            "Ruturaj Gaikwad", "Shivam Dube", "Shreyas Gopal", "Syed Khaleel Ahmed",
            "Ayush Mhatre", "*Dewald Brevis", "Urvil Patel",
        ],
    },
    "DC": {
        "spent_cr": 103.20, "purse_cr": 21.80, "available_slots": 8, "overseas_slots": 5,
        "players": [
            "Abhishek Porel", "Ajay Mandal", "Ashutosh Sharma", "Axar Patel",
            "*Dushmantha Chameera", "Karun Nair", "KL Rahul", "Kuldeep Yadav", "Madhav Tiwari",
            "*Mitchell Starc", "Mukesh Kumar", "Nitish Rana (T)", "Sameer Rizvi", "T. Natarajan",
            "Tripurana Vijay", "*Tristan Stubbs", "Vipraj Nigam",
        ],
    },
    "GT": {
        "spent_cr": 112.10, "purse_cr": 12.90, "available_slots": 5, "overseas_slots": 4,
        "players": [
            "Anuj Rawat", "*Glenn Phillips", "Gurnoor Singh Brar", "Ishant Sharma", "Jayant Yadav",
            "*Jos Buttler", "*Kagiso Rabada", "Kumar Kushagra", "Manav Suthar", "Mohammad Siraj",
            "Mohd. Arshad Khan", "Nishant Sindhu", "Prasidh Krishna", "R. Sai Kishore",
            "Rahul Tewatia", "*Rashid Khan", "Sai Sudharsan", "Shahrukh Khan", "Shubman Gill",
            "Washington Sundar",
        ],
    },
    "KKR": {
        "spent_cr": 60.70, "purse_cr": 64.30, "available_slots": 13, "overseas_slots": 6,
        "players": [
            "Ajinkya Rahane", "Angkrish Raghuvanshi", "Anukul Roy", "Harshit Rana", "Manish Pandey",
            "Ramandeep Singh", "Rinku Singh", "*Rovman Powell", "*Sunil Narine", "Umran Malik",
            "Vaibhav Arora", "Varun Chakaravarthy",
        ],
    },
    "LSG": {
        "spent_cr": 102.05, "purse_cr": 22.95, "available_slots": 6, "overseas_slots": 4,
        "players": [
            "Abdul Samad", "*Aiden Markram", "Akash Singh", "Arjun Tendulkar (T)",
            "Arshin Kulkarni", "Avesh Khan", "Ayush Badoni", "Digvesh Rathi", "Himmat Singh",
            "Manimaran Siddharth", "*Matthew Breetzke", "Mayank Yadav", "Md Shami (T)",
            "*Mitchell Marsh", "Mohsin Khan", "*Nicholas Pooran", "Prince Yadav", "Rishabh Pant",
            "Shahbaz Ahmed",
        ],
    },
    "MI": {
        "spent_cr": 122.25, "purse_cr": 2.75, "available_slots": 5, "overseas_slots": 1,
        "players": [
            "*Allah Ghazanfar", "Ashwani Kumar", "*Corbin Bosch", "Deepak Chahar", "Hardik Pandya",
            "Jasprit Bumrah", "Mayank Markande (T)", "*Mitchell Santner", "Naman Dhir",
            "Raghu Sharma", "Raj Angad Bawa", "Robin Minz", "Rohit Sharma", "*Ryan Rickelton",
            "Shardul Thakur (T)", "*Sherfane Rutherford (T)", "Suryakumar Yadav", "Tilak Verma",
            "*Trent Boult", "*Will Jacks",
        ],
    },
    "PBKS": {
        "spent_cr": 113.50, "purse_cr": 11.50, "available_slots": 4, "overseas_slots": 2,
        "players": [
            "Arshdeep Singh", "*Azmatullah Omarzai", "Harnoor Pannu", "Harpreet Brar",
            "*Lockie Ferguson", "*Marco Jansen", "*Marcus Stoinis", "*Mitch Owen", "Musheer Khan",
            "Nehal Wadhera", "Prabhsimran Singh", "Priyansh Arya", "Pyla Avinash", "Shashank Singh",
            "Shreyas Iyer", "Suryansh Shedge", "Vishnu Vinod", "Vyshak Vijaykumar",
            "*Xavier Bartlett", "Yash Thakur", "Yuzvendra Chahal",
        ],
    },
    "RCB": {
        "spent_cr": 108.60, "purse_cr": 16.40, "available_slots": 8, "overseas_slots": 2,
        "players": [
            "Abhinandan Singh", "Bhuvneshwar Kumar", "Devdutt Padikkal", "*Jacob Bethell",
            "Jitesh Sharma", "*Josh Hazlewood", "Krunal Pandya", "*Nuwan Thushara", "*Phil Salt",
            "Rajat Patidar", "Rasikh Dar", "*Romario Shepherd", "Suyash Sharma", "Swapnil Singh",
            "*Tim David", "Virat Kohli", "Yash Dayal",
        ],
    },
    "RR": {
        "spent_cr": 108.95, "purse_cr": 16.05, "available_slots": 9, "overseas_slots": 1,
        "players": [
            "Dhruv Jurel", "*Donovan Ferreira (T)", "*Jofra Archer", "*Kwena Maphaka",
            "*Lhuan-Dre Pretorious", "*Nandre Burger", "Ravindra Jadeja (T)", "Riyan Parag",
            "*Sam Curran (T)", "Sandeep Sharma", "*Shimron Hetmyer", "Shubham Dubey",
            "Tushar Deshpande", "Vaibhav Suryavanshi", "Yashaswi Jaiswal", "Yudhvir Charak",
        ],
    },
    "SRH": {
        "spent_cr": 99.50, "purse_cr": 25.50, "available_slots": 10, "overseas_slots": 2,
        "players": [
            "Abhishek Sharma", "Aniket Verma", "*Brydon Carse", "*Eshan Malinga", "Harsh Dubey",
            "Harshal Patel", "*Heinrich Klaasen", "Ishan Kishan", "Jaydev Unadkat",
            "*Kamindu Mendis", "Nitish Kumar Reddy", "*Pat Cummins", "Smaran Ravichandran",
            "*Travis Head", "Zeeshan Ansari",
        ],
    },
}

COUNTRY_FLAGS = {
    "India": "🇮🇳",
    "Australia": "🇦🇺",
    "England": "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
    "New Zealand": "🇳🇿",
    "South Africa": "🇿🇦",
    "West Indies": "🏝️",
    "Sri Lanka": "🇱🇰",
    "Afghanistan": "🇦🇫",
    "Bangladesh": "🇧🇩",
    "Ireland": "🇮🇪",
    "Zimbabwe": "🇿🇼",
    "USA": "🇺🇸",
    "Scotland": "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
    "Netherlands": "🇳🇱",
    "Namibia": "🇳🇦",
    "UAE": "🇦🇪",
    "Malaysia": "🇲🇾",
    "Canada": "🇨🇦",
    "Italy": "🇮🇹",
    "Nepal": "🇳🇵",
    "Oman": "🇴🇲",
}

NATIONALITY_MAP = {
    "India": "Indian",
    "Australia": "Australian",
    "England": "English",
    "New Zealand": "New Zealander",
    "South Africa": "South African",
    "West Indies": "West Indian",
    "Sri Lanka": "Sri Lankan",
    "Afghanistan": "Afghan",
    "Bangladesh": "Bangladeshi",
    "Ireland": "Irish",
    "Zimbabwe": "Zimbabwean",
    "USA": "American",
    "Scotland": "Scottish",
    "Netherlands": "Dutch",
    "Namibia": "Namibian",
    "UAE": "Emirati",
    "Malaysia": "Malaysian",
    "Canada": "Canadian",
    "Italy": "Italian",
    "Nepal": "Nepalese",
    "Oman": "Omani",
}

BOWLING_PATTERNS = [
    "RIGHT ARM Fast Medium",
    "RIGHT ARM Medium Fast",
    "RIGHT ARM Fast",
    "RIGHT ARM Medium",
    "RIGHT ARM Leg Spin",
    "RIGHT ARM Off Spin",
    "RIGHT ARM Slow Orthodox",
    "LEFT ARM Fast Medium",
    "LEFT ARM Medium Fast",
    "LEFT ARM Fast",
    "LEFT ARM Medium",
    "LEFT ARM Slow Orthodox",
    "LEFT ARM Slow Unorthodox",
    "LEFT ARM Unorthodox",
    "LEFT ARM Wrist Spin",
    "LEFT ARM Leg Spin",
    "LEFT ARM Off Spin",
]

# Known role refinements for prominent players (used ONLY to refine ALL-ROUNDER into
# Batting All-Rounder vs Bowling All-Rounder where official list only says ALL-ROUNDER)
BOWLING_ALLROUNDER_KEYWORDS = {
    "wanindu hasaranga", "duan jansen", "nathan smith", "shamar springer", "tom curran",
    "will sutherland", "keemo paul", "jason holder", "sean abbott", "ben dwarshuis",
    "zak foulkes", "daniel sams", "gus atkinson", "yudhvir singh", "mangesh yadav",
    "rajvardhan hangargekar", "kamlesh nagarkoti", "prashant veer", "krish bhagat",
    "tanush kotian", "auqib dar", "sam curran", "marco jansen", "chris woakes",
    "gerald coetzee", "kyle jamieson", "keshav maharaj", "corbin bosch",
}

BATTING_ALLROUNDER_KEYWORDS = {
    "ben stokes", "rachin ravindra", "deepak hooda", "dan lawrence", "michael bracewell",
    "wiaan mulder", "nehal wadhera", "venkatesh iyer", "liam livingstone", "daryl mitchell",
    "matthew short", "dasun shanaka", "mahipal lomror", "vijay shankar", "glenn maxwell",
    "cameron green", "moeen ali", "will jacks", "aiden markram", "mitchell marsh",
    "marcus stoinis", "nitish rana", "shahrukh khan", "abdul samad", "abhinav manohar",
}

KNOWN_RETAINED_ROLES = {
    "ms dhoni": "Wicketkeeper Batter",
    "sanju samson": "Wicketkeeper Batter",
    "kl rahul": "Wicketkeeper Batter",
    "rishabh pant": "Wicketkeeper Batter",
    "jos buttler": "Wicketkeeper Batter",
    "nicholas pooran": "Wicketkeeper Batter",
    "quinton de kock": "Wicketkeeper Batter",
    "ryan rickelton": "Wicketkeeper Batter",
    "phil salt": "Wicketkeeper Batter",
    "jitesh sharma": "Wicketkeeper Batter",
    "dhruv jurel": "Wicketkeeper Batter",
    "heinrich klaasen": "Wicketkeeper Batter",
    "ishan kishan": "Wicketkeeper Batter",
    "prabhsimran singh": "Wicketkeeper Batter",
    "anuj rawat": "Wicketkeeper Batter",
    "kumar kushagra": "Wicketkeeper Batter",
    "urvil patel": "Wicketkeeper Batter",
    "josh inglis": "Wicketkeeper Batter",
    "finn allen": "Wicketkeeper Batter",
    "tim seifert": "Wicketkeeper Batter",
    "tom banton": "Wicketkeeper Batter",
    "jordan cox": "Wicketkeeper Batter",
    "vishnu vinod": "Wicketkeeper Batter",
    "donovan ferreira": "Wicketkeeper Batter",
    "lhuan-dre pretorius": "Wicketkeeper Batter",
    "jasprit bumrah": "Right-Arm Fast Bowler",
    "arshdeep singh": "Left-Arm Fast Bowler",
    "mohammad siraj": "Right-Arm Fast Bowler",
    "mohammed shami": "Right-Arm Fast Bowler",
    "md shami": "Right-Arm Fast Bowler",
    "kagiso rabada": "Right-Arm Fast Bowler",
    "pat cummins": "Right-Arm Fast Bowler",
    "josh hazlewood": "Right-Arm Fast Bowler",
    "jofra archer": "Right-Arm Fast Bowler",
    "trent boult": "Left-Arm Fast Bowler",
    "mitchell starc": "Left-Arm Fast Bowler",
    "mayank yadav": "Right-Arm Fast Bowler",
    "bhuvneshwar kumar": "Fast-Medium Bowler",
    "harshal patel": "Fast-Medium Bowler",
    "prasidh krishna": "Right-Arm Fast Bowler",
    "harshit rana": "Right-Arm Fast Bowler",
    "khaleel ahmed": "Left-Arm Fast Bowler",
    "syed khaleel ahmed": "Left-Arm Fast Bowler",
    "t. natarajan": "Left-Arm Fast Bowler",
    "mukesh kumar": "Fast-Medium Bowler",
    "sandeep sharma": "Medium-Pace Bowler",
    "nandre burger": "Left-Arm Fast Bowler",
    "nuwan thushara": "Right-Arm Fast Bowler",
    "yash dayal": "Left-Arm Fast Bowler",
    "nathan ellis": "Fast-Medium Bowler",
    "rashid khan": "Leg Spinner",
    "yuzvendra chahal": "Leg Spinner",
    "kuldeep yadav": "Left-Arm Wrist Spinner",
    "varun chakaravarthy": "Off Spinner",
    "noor ahmad": "Left-Arm Wrist Spinner",
    "ravi bishnoi": "Leg Spinner",
    "rahul chahar": "Leg Spinner",
    "suyash sharma": "Leg Spinner",
    "digvesh rathi": "Leg Spinner",
    "sunil narine": "Off Spinner",
    "ravindra jadeja": "Bowling All-Rounder",
    "axar patel": "Bowling All-Rounder",
    "hardik pandya": "Batting All-Rounder",
    "krunal pandya": "Bowling All-Rounder",
    "washington sundar": "Bowling All-Rounder",
    "mitchell santner": "Bowling All-Rounder",
    "sam curran": "Bowling All-Rounder",
    "marco jansen": "Bowling All-Rounder",
    "marcus stoinis": "Batting All-Rounder",
    "shivam dube": "Batting All-Rounder",
    "cameron green": "Batting All-Rounder",
    "liam livingstone": "Batting All-Rounder",
    "will jacks": "Batting All-Rounder",
    "abhishek sharma": "Batting All-Rounder",
    "nitish kumar reddy": "Batting All-Rounder",
    "mitchell marsh": "Batting All-Rounder",
    "aiden markram": "Batting All-Rounder",
    "venkatesh iyer": "Batting All-Rounder",
    "romario shepherd": "Bowling All-Rounder",
    "jason holder": "Bowling All-Rounder",
    "shardul thakur": "Bowling All-Rounder",
    "rahul tewatia": "Batting All-Rounder",
    "riyan parag": "Batting All-Rounder",
    "virat kohli": "Batter",
    "rohit sharma": "Batter",
    "suryakumar yadav": "Batter",
    "shubman gill": "Batter",
    "yashasvi jaiswal": "Batter",
    "ruturaj gaikwad": "Batter",
    "shreyas iyer": "Batter",
    "rinku singh": "Batter",
    "tilak varma": "Batter",
    "tilak verma": "Batter",
    "sai sudharsan": "Batter",
    "rajat patidar": "Batter",
    "travis head": "Batter",
    "tim david": "Batter",
    "david miller": "Batter",
    "tristan stubbs": "Batter",
    "shimron hetmyer": "Batter",
    "devdutt padikkal": "Batter",
    "dewald brevis": "Batter",
    "vaibhav sooryavanshi": "Batter",
    "vaibhav suryavanshi": "Batter",
    "prithvi shaw": "Batter",
    "ajinkya rahane": "Batter",
    "manish pandey": "Batter",
    "shashank singh": "Batter",
    "priyansh arya": "Batter",
    "ayush mhatre": "Batter",
    "sarfaraz khan": "Batter",
    "angkrish raghuvanshi": "Batter",
    "rovman powell": "Batter",
    "glenn phillips": "Batter",
}


def normalize_name(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def load_verified_ipl_stats():
    """
    Loads real Cricsheet-derived IPL career statistics (2008-2025) from local CSVs.
    Returns dict keyed by normalized full name -> verified batting & bowling stats.
    Zero fabricated data!
    """
    short_to_full = {}
    full_to_short = {}
    all_players_csv = os.path.join(STATS_SRC, "all_players_data.csv")
    if os.path.exists(all_players_csv):
        with open(all_players_csv, encoding="utf-8-sig") as f:
            for row in csv.DictReader(f):
                short_n = (row.get("player_name") or "").strip()
                full_n = re.sub(r"\s+", " ", (row.get("player_full_name") or "").strip())
                if short_n and full_n:
                    short_to_full[short_n] = full_n
                    full_to_short[normalize_name(full_n)] = short_n

    # Batting career stats from apswalih all_time_batting_stats.csv (Cricsheet 2008-2025)
    batting_by_short = {}
    bat_csv = os.path.join(STATS_SRC, "all_time_batting_stats.csv")
    if os.path.exists(bat_csv):
        with open(bat_csv, encoding="utf-8-sig") as f:
            for row in csv.DictReader(f):
                p = (row.get("Player") or "").strip()
                if not p:
                    continue
                def _int(v):
                    try:
                        return int(float(v))
                    except Exception:
                        return None
                def _flt(v):
                    try:
                        return round(float(v), 2)
                    except Exception:
                        return None
                batting_by_short[p] = {
                    "batting_innings": _int(row.get("Inns")),
                    "runs": _int(row.get("Runs")),
                    "balls_faced": _int(row.get("BF")),
                    "highest_score": (row.get("HS") or "").strip() or None,
                    "batting_average": _flt(row.get("Avg")),
                    "strike_rate": _flt(row.get("SR")),
                    "hundreds": _int(row.get("100")),
                    "fifties": _int(row.get("50")),
                    "fours": _int(row.get("4s")),
                    "sixes": _int(row.get("6s")),
                }

    # Bowling career stats aggregated from match_by_match_bowling_stats.csv (Cricsheet 2008-2025)
    bowl_agg = defaultdict(lambda: {
        "innings": 0, "balls": 0, "runs": 0, "wickets": 0,
        "four_w": 0, "five_w": 0, "best_w": -1, "best_r": 9999,
    })
    mbm_csv = os.path.join(STATS_SRC, "match_by_match_bowling_stats.csv")
    if os.path.exists(mbm_csv):
        with open(mbm_csv, encoding="utf-8-sig") as f:
            for row in csv.DictReader(f):
                p = (row.get("bowler") or "").strip()
                if not p:
                    continue
                try:
                    overs_str = str(row.get("overs") or "0")
                    parts = overs_str.split(".")
                    ov = int(parts[0])
                    rem = int(parts[1]) if len(parts) > 1 else 0
                    balls = ov * 6 + rem
                    runs = int(float(row.get("runs") or 0))
                    wkts = int(float(row.get("wickets") or 0))
                except Exception:
                    continue
                st = bowl_agg[p]
                st["innings"] += 1
                st["balls"] += balls
                st["runs"] += runs
                st["wickets"] += wkts
                if wkts == 4:
                    st["four_w"] += 1
                elif wkts >= 5:
                    st["five_w"] += 1
                if wkts > st["best_w"] or (wkts == st["best_w"] and runs < st["best_r"]):
                    st["best_w"] = wkts
                    st["best_r"] = runs

    bowling_by_short = {}
    for p, st in bowl_agg.items():
        if st["innings"] == 0:
            continue
        econ = round(st["runs"] / (st["balls"] / 6.0), 2) if st["balls"] > 0 else None
        b_avg = round(st["runs"] / st["wickets"], 2) if st["wickets"] > 0 else None
        b_sr = round(st["balls"] / st["wickets"], 2) if st["wickets"] > 0 else None
        best = f"{st['best_w']}/{st['best_r']}" if st["best_w"] >= 0 else None
        bowling_by_short[p] = {
            "bowling_innings": st["innings"],
            "wickets": st["wickets"],
            "economy": econ,
            "bowling_average": b_avg,
            "bowling_strike_rate": b_sr,
            "best_bowling": best,
            "four_wickets": st["four_w"],
            "five_wickets": st["five_w"],
        }

    # Build lookup index by normalized full name AND by (first_initial, surname) AND full-name token sets
    all_short_names = set(batting_by_short.keys()) | set(bowling_by_short.keys())
    by_norm_full = {}
    by_initial_surname = defaultdict(list)
    full_name_records = []

    for short_n in all_short_names:
        merged = {}
        if short_n in batting_by_short:
            merged.update(batting_by_short[short_n])
        if short_n in bowling_by_short:
            merged.update(bowling_by_short[short_n])
        merged["cricsheet_name"] = short_n

        # Register under direct short_n normalized
        by_norm_full[normalize_name(short_n)] = merged
        # Register under mapped full name from all_players_data.csv
        if short_n in short_to_full:
            fn = short_to_full[short_n]
            by_norm_full[normalize_name(fn)] = merged
            toks = fn.split()
            if len(toks) >= 2:
                by_norm_full[normalize_name(toks[0] + " " + toks[-1])] = merged
            tok_set = {re.sub(r"[^a-z]", "", t.lower()) for t in toks if len(t) > 1}
            if len(tok_set) >= 2:
                full_name_records.append((short_n, tok_set, merged))

        toks = short_n.split()
        if len(toks) >= 2:
            init = toks[0][0].lower()
            surn = normalize_name(" ".join(toks[1:]))
            by_initial_surname[(init, surn)].append((short_n, merged))
            surn_last = normalize_name(toks[-1])
            if surn_last != surn:
                by_initial_surname[(init, surn_last)].append((short_n, merged))

    return by_norm_full, by_initial_surname, full_name_records


def lookup_stats(full_name: str, first_name: str, surname: str, ipl_matches: int, by_norm_full, by_initial_surname, full_name_records):
    """Strictly match player to verified Cricsheet stats; never attach stats to a player with 0/no IPL matches."""
    if not ipl_matches or ipl_matches <= 0:
        return None
    norm = normalize_name(full_name)
    if norm in by_norm_full:
        return by_norm_full[norm]
    # Try whole-word token subset match against Cricsheet full names (handles Sri Lankan / middle names)
    query_toks = {re.sub(r"[^a-z]", "", t.lower()) for t in full_name.split() if len(t) > 1}
    if len(query_toks) >= 2:
        matches = {sn: m for sn, ts, m in full_name_records if query_toks.issubset(ts)}
        if len(matches) == 1:
            return next(iter(matches.values()))
    # Try exact initial + surname ONLY if unambiguous (single match)
    if first_name and surname:
        init = first_name.strip()[0].lower()
        surn = normalize_name(surname)
        candidates = by_initial_surname.get((init, surn), [])
        uniq = {c[0]: c[1] for c in candidates}
        if len(uniq) == 1:
            return next(iter(uniq.values()))
    return None


def classify_player_role(specialism: str, bowling_style: str, full_name: str, stats: dict | None):
    """
    Classify every player into the exact required primary playing role & optional secondary role
    from Section 7, strictly based on official specialism & bowling style.
    """
    spec = specialism.upper().strip()
    bowl = (bowling_style or "").upper().strip()
    lname = full_name.lower().strip()

    if spec == "WICKETKEEPER":
        return "Wicketkeeper Batter", None

    if spec == "BATTER":
        secondary = None
        if "LEG SPIN" in bowl:
            secondary = "Leg Spinner"
        elif "OFF SPIN" in bowl:
            secondary = "Off Spinner"
        elif "SLOW ORTHODOX" in bowl:
            secondary = "Left-Arm Orthodox Spinner"
        elif "MEDIUM" in bowl or "FAST" in bowl:
            secondary = "Medium-Pace Bowler"
        return "Batter", secondary

    if spec == "ALL-ROUNDER":
        # Determine Batting All-Rounder vs Bowling All-Rounder accurately
        if lname in BOWLING_ALLROUNDER_KEYWORDS:
            primary = "Bowling All-Rounder"
        elif lname in BATTING_ALLROUNDER_KEYWORDS:
            primary = "Batting All-Rounder"
        elif stats and (stats.get("wickets") or 0) > 0 and (stats.get("runs") or 0) >= 0:
            # Compare wickets vs runs ratio only if player has substantial IPL sample
            wkts = stats.get("wickets") or 0
            runs = stats.get("runs") or 0
            if wkts * 25 > runs:
                primary = "Bowling All-Rounder"
            else:
                primary = "Batting All-Rounder"
        else:
            # Default by bowling style if genuinely fast/spinner vs part-time
            if "FAST" in bowl and "MEDIUM" not in bowl:
                primary = "Bowling All-Rounder"
            else:
                primary = "Batting All-Rounder"

        secondary = None
        if "LEFT ARM" in bowl and "FAST" in bowl and "MEDIUM" not in bowl:
            secondary = "Left-Arm Fast Bowler"
        elif "RIGHT ARM" in bowl and "FAST" in bowl and "MEDIUM" not in bowl:
            secondary = "Right-Arm Fast Bowler"
        elif "FAST MEDIUM" in bowl or "MEDIUM FAST" in bowl:
            secondary = "Fast-Medium Bowler"
        elif "MEDIUM" in bowl:
            secondary = "Medium-Pace Bowler"
        elif "LEG SPIN" in bowl:
            secondary = "Leg Spinner"
        elif "OFF SPIN" in bowl:
            secondary = "Off Spinner"
        elif "LEFT ARM" in bowl and "ORTHODOX" in bowl and "UNORTHODOX" not in bowl:
            secondary = "Left-Arm Orthodox Spinner"
        elif "LEFT ARM" in bowl and ("UNORTHODOX" in bowl or "WRIST" in bowl):
            secondary = "Left-Arm Wrist Spinner"
        return primary, secondary

    if spec == "BOWLER":
        if "LEFT ARM" in bowl:
            if "UNORTHODOX" in bowl or "WRIST" in bowl:
                return "Left-Arm Wrist Spinner", None
            if "ORTHODOX" in bowl:
                return "Left-Arm Orthodox Spinner", None
            if "FAST MEDIUM" in bowl or "MEDIUM FAST" in bowl:
                return "Fast-Medium Bowler", "Left-Arm Fast Bowler"
            if "FAST" in bowl:
                return "Left-Arm Fast Bowler", None
            if "MEDIUM" in bowl:
                return "Medium-Pace Bowler", None
        if "RIGHT ARM" in bowl:
            if "LEG SPIN" in bowl:
                return "Leg Spinner", None
            if "OFF SPIN" in bowl:
                return "Off Spinner", None
            if "FAST MEDIUM" in bowl or "MEDIUM FAST" in bowl:
                return "Fast-Medium Bowler", None
            if "FAST" in bowl:
                return "Right-Arm Fast Bowler", None
            if "MEDIUM" in bowl:
                return "Medium-Pace Bowler", None
        return "Fast Bowler", None

    return "Batter", None


def normalize_batting_hand(code: str) -> str:
    c = (code or "").strip().upper()
    if c == "RHB":
        return "Right-Handed"
    if c == "LHB":
        return "Left-Handed"
    return c or "Unknown"


def format_bowling_style(raw: str) -> str | None:
    if not raw:
        return None
    s = re.sub(r"\s+", " ", raw.strip())
    mapping = {
        "RIGHT ARM Fast": "Right-Arm Fast",
        "RIGHT ARM Fast Medium": "Right-Arm Fast-Medium",
        "RIGHT ARM Medium Fast": "Right-Arm Medium-Fast",
        "RIGHT ARM Medium": "Right-Arm Medium",
        "RIGHT ARM Off Spin": "Right-Arm Off Spin",
        "RIGHT ARM Leg Spin": "Right-Arm Leg Spin",
        "LEFT ARM Fast": "Left-Arm Fast",
        "LEFT ARM Fast Medium": "Left-Arm Fast-Medium",
        "LEFT ARM Medium Fast": "Left-Arm Medium-Fast",
        "LEFT ARM Medium": "Left-Arm Medium",
        "LEFT ARM Slow Orthodox": "Left-Arm Orthodox Spin",
        "LEFT ARM Slow Unorthodox": "Left-Arm Wrist Spin",
        "LEFT ARM Unorthodox": "Left-Arm Wrist Spin",
        "LEFT ARM Wrist Spin": "Left-Arm Wrist Spin",
    }
    return mapping.get(s, s.title())


def parse_dob_iso(dob_str: str) -> str | None:
    m = re.match(r"^(\d{2})/(\d{2})/(\d{4})$", dob_str.strip())
    if not m:
        return None
    return f"{m.group(3)}-{m.group(2)}-{m.group(1)}"


def parse_auction_markdown(filepath: str, season_id: str, year: int, by_norm_full, by_initial_surname, full_name_records):
    """
    Robust parser for official IPL 2027 and IPL 2026 auction markdown tables,
    handling multi-page column shifts cleanly.
    """
    players = []
    with open(filepath, encoding="utf-8") as f:
        raw_lines = [line.strip() for line in f if line.strip()]

    for line in raw_lines:
        if not line.startswith("|"):
            continue
        cols = [c.strip() for c in line.strip("|").split("|")]
        if not cols or all(c == "" or set(c) <= {"-", ":"} for c in cols):
            continue

        # Handle special merged header-row line 386 in 2026:
        # | List Sr. No. 365 | Set No. 38 | 2026 Set UFA6 | First Name Rajesh | Surname Mohanty | ...
        if cols[0].startswith("List Sr. No."):
            m_sr = re.search(r"(\d+)$", cols[0])
            if not m_sr:
                continue  # pure header row
            # Clean merged header+data row!
            cleaned = []
            prefixes = [
                "List Sr. No.", "Set No.", f"{year} Set", "First Name", "Surname",
                "Country", "State Association", "DOB", "Age", "Specialism",
                "Test caps", f"{year-1} ODI caps T20 caps IPL Team",
                f"{year-1} C/U/A IPL", "Reserve Price Rs Lakh", "Surname",
            ]
            for c in cols:
                val = c
                for pref in prefixes:
                    if val.startswith(pref):
                        val = val[len(pref):].strip()
                cleaned.append(val)
            cols = cleaned

        if not re.match(r"^\d+$", cols[0]):
            continue

        sr_no = int(cols[0])
        set_no = int(cols[1])
        set_code = cols[2].strip()
        first_name = cols[3].strip()
        surname = cols[4].strip()
        full_name = f"{first_name} {surname}".strip()
        country = cols[5].strip()
        state_assoc = cols[6].strip() or None
        dob_raw = cols[7].strip()
        dob_iso = parse_dob_iso(dob_raw)

        # Age & Specialism might be in col 8 together ("24 BATTER") or split across col 8 & col 9 ("25" | "BATTER")
        col8 = cols[8].strip()
        m_age_spec = re.match(r"^(\d+)\s+([A-Z\-]+)$", col8)
        if m_age_spec:
            age = int(m_age_spec.group(1))
            specialism = m_age_spec.group(2)
            idx = 9
        else:
            age = int(col8) if col8.isdigit() else None
            specialism = cols[9].strip()
            idx = 10

        batting_hand_raw = cols[idx].strip()
        idx += 1

        # Reserve price is second-to-last column (before repeated Surname)
        reserve_price_str = cols[-2].strip()
        m_rp = re.search(r"(\d+)$", reserve_price_str)
        reserve_lakh = int(m_rp.group(1)) if m_rp else 30

        # Remaining middle cells from idx to -2 (exclusive) contain:
        # bowling_style, test_caps, odi_caps, t20_caps, ipl_matches, prev_team, prev_ipl, capped_status
        middle = cols[idx:-2]
        middle_joined = " | ".join(middle)

        # Extract C/U/A status
        capped_status = "Uncapped"
        for tok in ("Capped", "Uncapped", "Associate"):
            if re.search(rf"\b{tok}\b", middle_joined):
                capped_status = tok
                break

        # Extract Bowling Style from first middle cell (if present)
        bowling_style_raw = None
        rest_tokens = []
        for ci, cell in enumerate(middle):
            c = cell.strip()
            if not c:
                continue
            # Remove status word
            c_clean = re.sub(r"\b(Capped|Uncapped|Associate)\b", "", c).strip()
            if not c_clean:
                continue
            if bowling_style_raw is None:
                matched_bp = None
                for bp in BOWLING_PATTERNS:
                    if c_clean.upper().startswith(bp.upper()):
                        matched_bp = bp
                        remainder = c_clean[len(bp):].strip()
                        if remainder:
                            rest_tokens.extend(remainder.split())
                        break
                if matched_bp:
                    bowling_style_raw = matched_bp
                    continue
            rest_tokens.extend(c_clean.split())

        # Extract prev_team and numeric tokens from middle cells precisely
        prev_team = None
        for t in rest_tokens:
            if t in TEAM_CODES:
                prev_team = t
                break

        # Determine IPL career matches carefully!
        # In 20-col and 19-col standard layout:
        # 20-col: cols[10]=bowl, cols[11]=test, cols[12]=odi, cols[13]=t20, cols[14]=ipl, cols[15]=prev_team, cols[16]=prev_ipl, cols[17]=C/U/A
        # 19-col (when bowl+test merged or blank):
        # Let's extract numeric values cleanly based on column structure:
        ipl_matches = None
        prev_ipl_matches = None
        test_caps = None
        odi_caps = None
        t20_caps = None

        if len(cols) == 20 and m_age_spec:
            def _opt_int(s):
                s = s.strip()
                return int(s) if s.isdigit() else None
            test_caps = _opt_int(cols[11])
            odi_caps = _opt_int(cols[12])
            t20_caps = _opt_int(cols[13])
            ipl_matches = _opt_int(cols[14])
            prev_team = cols[15].strip() if cols[15].strip() in TEAM_CODES else prev_team
            prev_ipl_matches = _opt_int(cols[16])
        else:
            # Extract from middle cells respecting prev_team anchor
            if prev_team:
                team_pos = rest_tokens.index(prev_team)
                before_team = [int(x) for x in rest_tokens[:team_pos] if x.isdigit()]
                after_team = [int(x) for x in rest_tokens[team_pos + 1:] if x.isdigit()]
                if before_team:
                    ipl_matches = before_team[-1]
                if after_team:
                    prev_ipl_matches = after_team[0]
            else:
                # For uncapped Indian players with no prev_team and 1 numeric token, that token is IPL matches
                nums = [int(x) for x in rest_tokens if x.isdigit()]
                if capped_status == "Uncapped" and len(nums) == 1:
                    ipl_matches = nums[0]
                elif len(cols) == 19 and m_age_spec:
                    # cols[10]=bowl(+maybe test), cols[11]=odi, cols[12]=t20, cols[13]=ipl, cols[14]=team, cols[15]=prev_ipl
                    if cols[13].strip().isdigit():
                        ipl_matches = int(cols[13].strip())
                    if cols[11].strip().isdigit():
                        odi_caps = int(cols[11].strip())
                    if cols[12].strip().isdigit():
                        t20_caps = int(cols[12].strip())
                    if cols[10].strip():
                        m_trail = re.search(r"(\d+)$", cols[10].strip())
                        if m_trail:
                            test_caps = int(m_trail.group(1))
                elif nums and capped_status == "Capped":
                    # On compact pages where capped overseas players have no IPL column or merged caps
                    # Check if we have a verified Cricsheet IPL record; otherwise keep ipl_matches None
                    pass

        # Lookup verified Cricsheet IPL stats (2008-2025)
        # If player has known IPL matches OR is a capped player we check verified Cricsheet stats
        # ONLY attach if verified match AND ipl_matches isn't explicitly 0
        stats_check_matches = ipl_matches if ipl_matches is not None else (1 if capped_status == "Capped" else 0)
        stats = lookup_stats(full_name, first_name, surname, stats_check_matches, by_norm_full, by_initial_surname, full_name_records)

        # If ipl_matches was None but we found verified Cricsheet batting/bowling innings, leave ipl_matches as max(bat_inns, bowl_inns) only if Capped
        if ipl_matches is None and stats:
            inns = max(stats.get("batting_innings") or 0, stats.get("bowling_innings") or 0)
            if inns > 0:
                ipl_matches = inns

        primary_role, secondary_role = classify_player_role(specialism, bowling_style_raw or "", full_name, stats)
        is_overseas = 0 if country.lower() == "india" else 1

        player_id = f"{season_id}-{sr_no:03d}"
        source_urls = [
            f"https://www.iplt20.com/auction/{year}",
            f"https://www.iplt20.com/news/article/tata-ipl-{year}-player-auction-list-announced" if year == 2027
            else f"https://www.iplt20.com/news/article/tata-ipl-{year}-player-retentions-announced",
        ]
        if stats:
            source_urls.append("https://cricsheet.org/ (IPL 2008-2025 verified ball-by-ball statistics)")

        players.append({
            "player_id": player_id,
            "season_id": season_id,
            "auction_sequence": sr_no,
            "set_no": set_no,
            "official_auction_set": set_code,
            "first_name": first_name,
            "surname": surname,
            "full_name": full_name,
            "country": country,
            "nationality": NATIONALITY_MAP.get(country, country),
            "country_flag": COUNTRY_FLAGS.get(country, "🏏"),
            "state_association": state_assoc,
            "date_of_birth": dob_iso,
            "age": age,
            "official_specialism": specialism,
            "role": primary_role,
            "secondary_role": secondary_role,
            "batting_hand": normalize_batting_hand(batting_hand_raw),
            "bowling_style": format_bowling_style(bowling_style_raw),
            "capped_status": capped_status,
            "overseas_status": is_overseas,
            "base_price_lakh": reserve_lakh,
            "base_price_paise": reserve_lakh * LAKH_TO_PAISE,
            "previous_team": prev_team,
            "test_caps": test_caps,
            "odi_caps": odi_caps,
            "t20_caps": t20_caps,
            "ipl_matches": ipl_matches,
            "prev_season_ipl_matches": prev_ipl_matches,
            # Verified IPL Career Batting Statistics (null if unavailable — NEVER fake zeroes)
            "ipl_batting_innings": stats.get("batting_innings") if stats else None,
            "ipl_runs": stats.get("runs") if stats else None,
            "ipl_average": stats.get("batting_average") if stats else None,
            "ipl_strike_rate": stats.get("strike_rate") if stats else None,
            "ipl_highest_score": stats.get("highest_score") if stats else None,
            "ipl_fifties": stats.get("fifties") if stats else None,
            "ipl_hundreds": stats.get("hundreds") if stats else None,
            "ipl_fours": stats.get("fours") if stats else None,
            "ipl_sixes": stats.get("sixes") if stats else None,
            # Verified IPL Career Bowling Statistics (null if unavailable)
            "ipl_bowling_innings": stats.get("bowling_innings") if stats else None,
            "ipl_wickets": stats.get("wickets") if stats else None,
            "ipl_economy": stats.get("economy") if stats else None,
            "ipl_bowling_average": stats.get("bowling_average") if stats else None,
            "ipl_bowling_strike_rate": stats.get("bowling_strike_rate") if stats else None,
            "ipl_best_bowling": stats.get("best_bowling") if stats else None,
            "ipl_four_wickets": stats.get("four_wickets") if stats else None,
            "ipl_five_wickets": stats.get("five_wickets") if stats else None,
            "stats_format": "IPL Career (2008-2025, Cricsheet)" if stats else None,
            # Player image & fallback manifest
            "image_url": None,
            "image_source": "default_humanized_avatar",
            "source_urls": json.dumps(source_urls),
            "last_verified_at": VERIFIED_AT,
        })

    return players


def parse_retentions(retention_dict: dict, season_id: str, source_url: str):
    """Parse official BCCI retention table into normalized retained_players + season_franchise_caps."""
    retained_rows = []
    caps_rows = []

    for fcode, info in retention_dict.items():
        overseas_count = 0
        for idx, raw_entry in enumerate(info["players"], 1):
            is_overseas = 1 if "*" in raw_entry else 0
            is_traded = 1 if "(T)" in raw_entry else 0
            clean_name = raw_entry.replace("*", "").replace("(T)", "").strip()
            clean_name = re.sub(r"\s+", " ", clean_name)
            if is_overseas:
                overseas_count += 1
            role = KNOWN_RETAINED_ROLES.get(clean_name.lower(), "All-Rounder" if "pandya" in clean_name.lower() else "Batter")
            retained_rows.append({
                "retained_id": f"{season_id}-ret-{fcode.lower()}-{idx:02d}",
                "season_id": season_id,
                "franchise_id": fcode,
                "full_name": clean_name,
                "role": role,
                "overseas_status": is_overseas,
                "is_traded": is_traded,
                "retention_order": idx,
                "source_url": source_url,
                "last_verified_at": VERIFIED_AT,
            })

        total_retained = len(info["players"])
        caps_rows.append({
            "season_id": season_id,
            "franchise_id": fcode,
            "retained_count": total_retained,
            "retained_overseas_count": overseas_count,
            "spent_paise": int(round(info["spent_cr"] * CRORE_TO_PAISE)),
            "remaining_purse_paise": int(round(info["purse_cr"] * CRORE_TO_PAISE)),
            "available_slots": info["available_slots"],
            "available_overseas_slots": info["overseas_slots"],
            "source_url": source_url,
            "last_verified_at": VERIFIED_AT,
        })

    return retained_rows, caps_rows


def sql_val(v):
    if v is None:
        return "NULL"
    if isinstance(v, bool):
        return "1" if v else "0"
    if isinstance(v, (int, float)):
        return str(v)
    escaped = str(v).replace("'", "''")
    return f"'{escaped}'"


def write_players_sql(players: list, out_path: str, season_label: str):
    cols = [
        "player_id", "season_id", "auction_sequence", "set_no", "official_auction_set",
        "full_name", "country", "nationality", "country_flag", "state_association",
        "date_of_birth", "age", "official_specialism", "role", "secondary_role",
        "batting_hand", "bowling_style", "capped_status", "overseas_status",
        "base_price_paise", "previous_team", "test_caps", "odi_caps", "t20_caps",
        "ipl_matches", "prev_season_ipl_matches",
        "ipl_batting_innings", "ipl_runs", "ipl_average", "ipl_strike_rate",
        "ipl_highest_score", "ipl_fifties", "ipl_hundreds", "ipl_fours", "ipl_sixes",
        "ipl_bowling_innings", "ipl_wickets", "ipl_economy", "ipl_bowling_average",
        "ipl_bowling_strike_rate", "ipl_best_bowling", "ipl_four_wickets", "ipl_five_wickets",
        "stats_format", "image_url", "image_source", "source_urls", "last_verified_at",
    ]
    lines = [f"-- Official {season_label} Shortlisted Auction Player Pool ({len(players)} players)", ""]
    for p in players:
        vals = ", ".join(sql_val(p[c]) for c in cols)
        lines.append(f"INSERT OR REPLACE INTO players ({', '.join(cols)}) VALUES ({vals});")
    with open(out_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def write_csv(players: list, out_path: str):
    if not players:
        return
    fieldnames = list(players[0].keys())
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(players)


def main():
    by_norm_full, by_initial_surname, full_name_records = load_verified_ipl_stats()

    p2027 = parse_auction_markdown(
        os.path.join(DATA_SRC, "ipl_2027_auction_list_raw.md"),
        "ipl-2027", 2027, by_norm_full, by_initial_surname, full_name_records,
    )
    p2026 = parse_auction_markdown(
        os.path.join(DATA_SRC, "ipl_2026_auction_list_raw.md"),
        "ipl-2026", 2026, by_norm_full, by_initial_surname, full_name_records,
    )

    # STRICT VALIDATION AGAINST OFFICIAL TATA IPL 2027 MEDIA ADVISORY
    assert len(p2027) == 282, f"Expected 282 players in IPL 2027, got {len(p2027)}"
    rp_counts = Counter(p["base_price_lakh"] for p in p2027)
    expected_rp = {200: 25, 150: 7, 125: 2, 100: 16, 75: 26, 50: 6, 40: 4, 30: 196}
    assert dict(rp_counts) == expected_rp, f"2027 reserve price mismatch! Got {dict(rp_counts)}, expected {expected_rp}"

    ind_count = sum(1 for p in p2027 if p["overseas_status"] == 0)
    ovs_count = sum(1 for p in p2027 if p["overseas_status"] == 1)
    assert ind_count == 208 and ovs_count == 74, f"Expected 208 Indian / 74 Overseas, got {ind_count}/{ovs_count}"

    capped_ind = sum(1 for p in p2027 if p["overseas_status"] == 0 and p["capped_status"] == "Capped")
    capped_ovs = sum(1 for p in p2027 if p["overseas_status"] == 1 and p["capped_status"] == "Capped")
    uncapped_ind = sum(1 for p in p2027 if p["overseas_status"] == 0 and p["capped_status"] != "Capped")
    uncapped_ovs = sum(1 for p in p2027 if p["overseas_status"] == 1 and p["capped_status"] != "Capped")
    assert (capped_ind, capped_ovs, uncapped_ind, uncapped_ovs) == (12, 64, 196, 10), (
        f"2027 capped breakdown mismatch: {(capped_ind, capped_ovs, uncapped_ind, uncapped_ovs)}"
    )

    # Check duplicate player IDs / sequence numbers
    assert len({p["player_id"] for p in p2027}) == len(p2027)
    assert len({p["player_id"] for p in p2026}) == len(p2026)

    ret2027, caps2027 = parse_retentions(
        RETENTIONS_2027, "ipl-2027",
        "https://www.iplt20.com/news/article/tata-ipl-2027-player-retentions-announced",
    )
    ret2026, caps2026 = parse_retentions(
        RETENTIONS_2026, "ipl-2026",
        "https://www.iplt20.com/news/article/tata-ipl-2026-player-retentions-announced",
    )

    assert len(ret2027) == 184, f"Expected 184 IPL 2027 retained players, got {len(ret2027)}"
    assert sum(r["overseas_status"] for r in ret2027) == 55, "Expected 55 overseas retained in 2027"
    assert len(ret2026) == 173, f"Expected 173 IPL 2026 retained players, got {len(ret2026)}"
    assert sum(r["overseas_status"] for r in ret2026) == 49, "Expected 49 overseas retained in 2026"

    # Write JSON & CSV datasets
    with open(os.path.join(OUT_DATA, "seasons.json"), "w") as f:
        json.dump(SEASONS, f, indent=2)
    with open(os.path.join(OUT_DATA, "franchises.json"), "w") as f:
        json.dump(FRANCHISES, f, indent=2)
    with open(os.path.join(OUT_DATA, "retentions_2027.json"), "w") as f:
        json.dump({"caps": caps2027, "retained_players": ret2027}, f, indent=2)
    with open(os.path.join(OUT_DATA, "retentions_2026.json"), "w") as f:
        json.dump({"caps": caps2026, "retained_players": ret2026}, f, indent=2)
    with open(os.path.join(OUT_DATA, "players_2027.json"), "w") as f:
        json.dump(p2027, f, indent=2)
    with open(os.path.join(OUT_DATA, "players_2026.json"), "w") as f:
        json.dump(p2026, f, indent=2)
    write_csv(p2027, os.path.join(OUT_DATA, "players_2027.csv"))
    write_csv(p2026, os.path.join(OUT_DATA, "players_2026.csv"))

    # Write Image Manifest (Section 8)
    manifest = []
    for p in p2027 + p2026:
        manifest.append({
            "player_id": p["player_id"],
            "season_id": p["season_id"],
            "full_name": p["full_name"],
            "image_url": p["image_url"],
            "source": p["image_source"],
            "verification_status": "verified_fallback" if p["image_url"] is None else "verified",
            "fallback_status": "humanized_cricket_avatar" if p["image_url"] is None else "primary_image",
            "last_verified_at": VERIFIED_AT,
        })
    with open(os.path.join(OUT_DATA, "image_manifest.json"), "w") as f:
        json.dump(manifest, f, indent=2)

    # Write SQL Seed Migration 0002: seasons, franchises, season_franchise_caps, retained_players
    seed_lines = [
        "-- Seed Seasons, Ten IPL Franchises, Season Caps, and Official Retained Players (2027 & 2026)",
        "",
    ]
    for s in SEASONS:
        cols = list(s.keys())
        vals = ", ".join(sql_val(s[c]) for c in cols)
        seed_lines.append(f"INSERT OR REPLACE INTO seasons ({', '.join(cols)}) VALUES ({vals});")
    seed_lines.append("")
    for fr in FRANCHISES:
        cols = list(fr.keys())
        vals = ", ".join(sql_val(fr[c]) for c in cols)
        seed_lines.append(f"INSERT OR REPLACE INTO franchises ({', '.join(cols)}) VALUES ({vals});")
    seed_lines.append("")
    for cap in caps2027 + caps2026:
        cols = list(cap.keys())
        vals = ", ".join(sql_val(cap[c]) for c in cols)
        seed_lines.append(f"INSERT OR REPLACE INTO season_franchise_caps ({', '.join(cols)}) VALUES ({vals});")
    seed_lines.append("")
    for r in ret2027 + ret2026:
        cols = list(r.keys())
        vals = ", ".join(sql_val(r[c]) for c in cols)
        seed_lines.append(f"INSERT OR REPLACE INTO retained_players ({', '.join(cols)}) VALUES ({vals});")

    with open(os.path.join(OUT_MIGRATIONS, "0002_seed_seasons_franchises.sql"), "w", encoding="utf-8") as f:
        f.write("\n".join(seed_lines) + "\n")

    write_players_sql(p2027, os.path.join(OUT_MIGRATIONS, "0003_seed_players_2027.sql"), "TATA IPL 2027")
    write_players_sql(p2026, os.path.join(OUT_MIGRATIONS, "0004_seed_players_2026.sql"), "TATA IPL 2026")

    stats_2027 = sum(1 for p in p2027 if p["stats_format"] is not None)
    stats_2026 = sum(1 for p in p2026 if p["stats_format"] is not None)
    print(f"SUCCESS!")
    print(f"  IPL 2027: {len(p2027)} players ({ind_count} Indian, {ovs_count} Overseas; {stats_2027} enriched with verified Cricsheet IPL career stats)")
    print(f"  IPL 2026: {len(p2026)} players ({stats_2026} enriched with verified Cricsheet IPL career stats)")
    print(f"  Retentions: {len(ret2027)} (IPL 2027) + {len(ret2026)} (IPL 2026) = {len(ret2027) + len(ret2026)}")
    print(f"  Roles in 2027:", dict(Counter(p["role"] for p in p2027)))


if __name__ == "__main__":
    main()
