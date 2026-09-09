import { useContext } from "react";
import { Col, Form } from "react-bootstrap";
import { PlayerTableContext } from "../../context/PlayerTableContext";

const CompareSelectedFilter = () => {
  const { filterOptions, setFilterOptions } = useContext(PlayerTableContext);

  return (
    <Col sm={3} lg="auto" className="mb-3">
      <Form.Group controlId="compareSelectedToggle">
        <Form.Label>Compare Selected</Form.Label>
        <Form.Switch
          type="switch"
          id="compareSelectedToggle"
          label=""
          checked={filterOptions.compareSelected}
          onChange={(event) =>
            setFilterOptions({
              ...filterOptions,
              compareSelected: event.target.checked,
            })
          }
        />
      </Form.Group>
    </Col>
  );
};

export default CompareSelectedFilter;
