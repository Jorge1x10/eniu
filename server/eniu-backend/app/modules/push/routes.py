from flask import Blueprint, jsonify, request
from flask_jwt_extended import get_jwt_identity, jwt_required

from .services import register_device, unregister_device

push_bp = Blueprint("push", __name__, url_prefix="/api/push")


def _respond(result_status):
    result, status = result_status
    response = jsonify(result)
    response.headers["Cache-Control"] = "no-store"
    return response, status


@push_bp.post("/devices")
@jwt_required()
def post_device():
    return _respond(register_device(get_jwt_identity(), request.get_json(silent=True)))


@push_bp.delete("/devices")
@jwt_required()
def delete_device():
    return _respond(unregister_device(get_jwt_identity(), request.get_json(silent=True)))
