import httpx
from jose import jwt
from fastapi import HTTPException, status
from app.config import get_settings

settings = get_settings()

class Auth0Service:
    _jwks = None

    @classmethod
    async def get_jwks(cls):
        if cls._jwks is None:
            url = f"https://{settings.AUTH0_DOMAIN}/.well-known/jwks.json"
            async with httpx.AsyncClient() as client:
                response = await client.get(url)
                if response.status_code != 200:
                    raise Exception("Could not fetch JWKS from Auth0")
                cls._jwks = response.json()
        return cls._jwks

    @classmethod
    async def validate_token(cls, token: str):
        try:
            jwks = await cls.get_jwks()
            unverified_header = jwt.get_unverified_header(token)
            rsa_key = {}
            for key in jwks["keys"]:
                if key["kid"] == unverified_header["kid"]:
                    rsa_key = {
                        "kty": key["kty"],
                        "kid": key["kid"],
                        "use": key["use"],
                        "n": key["n"],
                        "e": key["e"]
                    }
            
            if rsa_key:
                payload = jwt.decode(
                    token,
                    rsa_key,
                    algorithms=[settings.AUTH0_ALGORITHMS],
                    audience=settings.AUTH0_API_AUDIENCE,
                    issuer=f"https://{settings.AUTH0_DOMAIN}/"
                )
                return payload
        except Exception as e:
            print(f"Auth0 Token Validation Error: {e}")
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Invalid token: {str(e)}"
            )
        
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unable to find appropriate key"
        )
