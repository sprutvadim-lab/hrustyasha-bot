import {
  CITY_DELIVERY_PRICE,
  FREE_DELIVERY_FROM,
  ORDER_STEPS,
} from "../config.js";

function calcCityDeliveryRub(discountedSubtotalRub) {
  const subtotal = Number(discountedSubtotalRub) || 0;
  return subtotal >= FREE_DELIVERY_FROM ? 0 : CITY_DELIVERY_PRICE;
}