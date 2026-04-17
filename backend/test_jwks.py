import asyncio
import os
import sys

# Ensure app is in path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from app.services.auth0 import Auth0Service

async def main():
    try:
        jwks = await Auth0Service.get_jwks()
        print("JWKS fetch successful!")
        print([k['kid'] for k in jwks.get('keys', [])])
    except Exception as e:
        print("Error fetching JWKS:", e)

asyncio.run(main())
