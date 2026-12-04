from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

PRICE_ID_PATTERN = r"^price_[A-Za-z0-9]{1,60}$"


class PurchaseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    price_id: str = Field(pattern=PRICE_ID_PATTERN)
    quantity: int = Field(default=1, ge=1)


class CheckoutResponse(BaseModel):
    url: str
    session_id: str


class PortalResponse(BaseModel):
    url: str


class PublicConfigResponse(BaseModel):
    publishable_key: str
    merchant_display_name: str
    price_ids: list[str]


class SubscriptionStatusResponse(BaseModel):
    has_access: bool
    status: str | None
    price_id: str | None
    current_period_end: datetime | None
    cancel_at_period_end: bool


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    price_id: str | None
    quantity: int
    amount: int | None
    currency: str | None
    status: str
    created_at: datetime
