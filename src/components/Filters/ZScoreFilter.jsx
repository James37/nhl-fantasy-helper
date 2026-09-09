import { useContext, useState } from "react";
import {
  Alert,
  Button,
  Col,
  Container,
  Form,
  Modal,
  OverlayTrigger,
  Row,
  Tooltip,
} from "react-bootstrap";
import headers from "../../data/tableHeaders.json";
import defaultPositionMultipliers from "../../data/defaultPositionMultipliers.json";
import defaultRankingEligibility from "../../data/defaultRankingEligibility.json";
import defaultSeasonWeights from "../../data/defaultSeasonWeights.json";
import defaultWeights from "../../data/defaultWeights.json";
import { PlayerTableContext } from "../../context/PlayerTableContext";
import { getShortFormSeason } from "../../util/utilFunctions";
import { validateRankingSettings } from "../../util/rankingPipeline";

// Number inputs expose strings. Convert the complete draft only when Apply is
// clicked so incomplete edits never leak into live ranking settings.
const toNumbers = (values) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, Number(value)]),
  );

const getNumericSettings = (draft) => ({
  weights: {
    skater: toNumbers(draft.weights.skater),
    goalie: toNumbers(draft.weights.goalie),
  },
  seasonWeights: toNumbers(draft.seasonWeights),
  positionMultipliers: toNumbers(draft.positionMultipliers),
  eligibility: toNumbers(draft.eligibility),
});

const ZScoreFilter = () => {
  const [showModal, setShowModal] = useState(false);
  const [errors, setErrors] = useState([]);
  const {
    positionMultipliers,
    weights,
    setPositionMultipliers,
    setWeights,
    seasonWeights,
    setSeasonWeights,
    rankingEligibility,
    setRankingEligibility,
  } = useContext(PlayerTableContext);
  const [draft, setDraft] = useState({
    positionMultipliers,
    weights,
    seasonWeights,
    eligibility: rankingEligibility,
  });

  const openModal = () => {
    // Each open starts from the committed settings. This is what makes Cancel
    // and the modal close button discard edits from the previous session.
    setDraft({
      positionMultipliers,
      weights,
      seasonWeights,
      eligibility: rankingEligibility,
    });
    setErrors([]);
    setShowModal(true);
  };

  // Supports both flat settings and role-nested category weights without
  // mutating the objects currently used by the ranking pipeline.
  const updateDraft = (section, key, value, role) => {
    setDraft((current) => {
      if (role) {
        return {
          ...current,
          [section]: {
            ...current[section],
            [role]: {
              ...current[section][role],
              [key]: value,
            },
          },
        };
      }

      return {
        ...current,
        [section]: { ...current[section], [key]: value },
      };
    });
  };

  const applyChanges = () => {
    const numericSettings = getNumericSettings(draft);
    const validationErrors = validateRankingSettings(numericSettings);

    if (validationErrors.length) {
      setErrors(validationErrors);
      return;
    }

    // Commit every validated section together so the table never observes a
    // partially applied combination of settings.
    setPositionMultipliers(numericSettings.positionMultipliers);
    setWeights(numericSettings.weights);
    setSeasonWeights(numericSettings.seasonWeights);
    setRankingEligibility(numericSettings.eligibility);
    setShowModal(false);
  };

  const resetToDefaults = () => {
    // Reset changes the draft only; the user must still choose Apply.
    setDraft({
      positionMultipliers: defaultPositionMultipliers,
      weights: defaultWeights,
      seasonWeights: defaultSeasonWeights,
      eligibility: defaultRankingEligibility,
    });
    setErrors([]);
  };

  // The tooltip summarizes committed values, not unfinished modal edits.
  const tooltip = (
    <Tooltip>
      <div className="my-4">
        <div className="fw-bold mb-1">Scoring Eligibility</div>
        Skaters: {rankingEligibility.skaterMinGames}+ GP, Goalies:{" "}
        {rankingEligibility.goalieMinGames}+ GP
        <hr />
        <div className="fw-bold mb-1">Position Weights</div>
        {Object.entries(positionMultipliers)
          .map(([position, value]) => `${position}: ${value}`)
          .join(", ")}
        <hr />
        <div className="fw-bold mb-1">Skater Stats</div>
        {Object.entries(weights.skater)
          .map(([stat, value]) => {
            const header = headers.find((item) => item.key === stat);
            return `${header?.label || stat}: ${value}`;
          })
          .join(", ")}
        <hr />
        <div className="fw-bold mb-1">Goalie Stats</div>
        {Object.entries(weights.goalie)
          .map(([stat, value]) => {
            const header = headers.find((item) => item.key === stat);
            return `${header?.label || stat}: ${value}`;
          })
          .join(", ")}
        <hr />
        <div className="fw-bold mb-1">Season Weights</div>
        {Object.entries(seasonWeights)
          .map(
            ([season, value]) => `${getShortFormSeason(season)}: ${value}`,
          )
          .join(", ")}
      </div>
    </Tooltip>
  );

  return (
    <>
      <OverlayTrigger placement="bottom" overlay={tooltip}>
        <Col sm={3} lg="auto" className="mb-3">
          <Form.Group controlId="zScoreFilter">
            <Form.Label>Z-Score</Form.Label>
            <div>
              <Button variant="outline-primary" size="sm" onClick={openModal}>
                Customize
              </Button>
            </div>
          </Form.Group>
        </Col>
      </OverlayTrigger>

      <Modal show={showModal} onHide={() => setShowModal(false)} size="lg">
        <Modal.Header closeButton>Z-Score Weights</Modal.Header>
        <Modal.Body>
          <Container>
            {errors.length > 0 && (
              <Alert variant="danger">
                {errors.map((error) => (
                  <div key={error}>{error}</div>
                ))}
              </Alert>
            )}

            <Form className="my-2">
              <Row className="mb-4">
                <Col>
                  <Form.Label className="fw-bold mb-3">
                    Scoring Eligibility
                  </Form.Label>
                  <Row>
                    {[
                      ["skaterMinGames", "Skater Min. GP"],
                      ["goalieMinGames", "Goalie Min. GP"],
                    ].map(([key, label]) => (
                      <Col key={key} className="mb-4">
                        <Form.Group controlId={key}>
                          <Form.Label>{label}</Form.Label>
                          <Form.Control
                            type="number"
                            size="sm"
                            min="0"
                            step="1"
                            value={draft.eligibility[key]}
                            onChange={(event) =>
                              updateDraft(
                                "eligibility",
                                key,
                                event.target.value,
                              )
                            }
                          />
                        </Form.Group>
                      </Col>
                    ))}
                  </Row>
                </Col>
              </Row>

              <Row className="mb-4">
                <Col>
                  <Form.Label className="fw-bold mb-3">
                    Position Weights
                  </Form.Label>
                  <Row>
                    {Object.keys(draft.positionMultipliers).map((position) => (
                      <Col key={position} className="mb-4">
                        <Form.Group controlId={`multiplier-${position}`}>
                          <Form.Label>{position}</Form.Label>
                          <Form.Control
                            type="number"
                            size="sm"
                            min="0"
                            step="any"
                            value={draft.positionMultipliers[position]}
                            onChange={(event) =>
                              updateDraft(
                                "positionMultipliers",
                                position,
                                event.target.value,
                              )
                            }
                          />
                        </Form.Group>
                      </Col>
                    ))}
                  </Row>
                </Col>
              </Row>

              {["skater", "goalie"].map((role) => (
                <Row className="mb-4" key={role}>
                  <Col>
                    <Form.Label className="fw-bold mb-3 text-capitalize">
                      {role} Stats
                    </Form.Label>
                    <Row>
                      {Object.keys(draft.weights[role]).map((stat) => (
                        <Col
                          key={stat}
                          xs={role === "skater" ? 3 : undefined}
                          sm={role === "skater" ? true : undefined}
                          className="mb-4"
                        >
                          <Form.Group controlId={`${role}-${stat}`}>
                            <Form.Label>
                              {headers.find((header) => header.key === stat)
                                ?.label || stat}
                            </Form.Label>
                            <Form.Control
                              type="number"
                              size="sm"
                              step="any"
                              value={draft.weights[role][stat]}
                              onChange={(event) =>
                                updateDraft(
                                  "weights",
                                  stat,
                                  event.target.value,
                                  role,
                                )
                              }
                            />
                          </Form.Group>
                        </Col>
                      ))}
                    </Row>
                  </Col>
                </Row>
              ))}

              <Row>
                <Col>
                  <Form.Label className="fw-bold mb-3">
                    Summed Season
                  </Form.Label>
                  <Row>
                    {Object.keys(draft.seasonWeights).map((season) => (
                      <Col key={season} className="mb-4">
                        <Form.Group controlId={`season-${season}`}>
                          <Form.Label>{getShortFormSeason(season)}</Form.Label>
                          <Form.Control
                            type="number"
                            size="sm"
                            min="0"
                            step="any"
                            value={draft.seasonWeights[season]}
                            onChange={(event) =>
                              updateDraft(
                                "seasonWeights",
                                season,
                                event.target.value,
                              )
                            }
                          />
                        </Form.Group>
                      </Col>
                    ))}
                  </Row>
                </Col>
              </Row>
            </Form>
          </Container>
        </Modal.Body>
        <Modal.Footer>
          <Button
            size="sm"
            variant="outline-secondary"
            onClick={resetToDefaults}
          >
            Reset
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setShowModal(false)}
          >
            Cancel
          </Button>
          <Button size="sm" variant="primary" onClick={applyChanges}>
            Apply
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
};

export default ZScoreFilter;
